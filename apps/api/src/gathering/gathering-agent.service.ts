import type {
  AgentActionStep, AgentAuto, AgentBoard, AgentConfirm, AgentConfirmResult, AgentDraft, AgentLogItem, AgentPlanResult, AgentPlanStep, AgentTodo,
} from '@happiness/api-contract';
import { Injectable, Logger } from '@nestjs/common';
import type { gathering_notifications, gatherings } from '../generated/prisma/client.js';
import { AppError } from '../common/app-error.js';
import { SharedLimitService } from '../common/shared-limit.service.js';
import { localDateTime, now, wallClockNow } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ACTION_STEPS, ActionStep, AGENT_ASK, AGENT_DONE, AGENT_JOB, AGENT_QUESTION, agentFinished, AgentFlags, agentGuard, AgentRecords, agentSteps,
  AgentStepView, DAY_REMINDER, dayBeforeMessage, decodeFlags, encodeFlags, GATHERING_WRAP, memoryFrom, memoryLines, parseGoal, questionMessage,
  NEXT_ASK_AFTER, RECRUIT_AGAIN, recruitAgainMessage, STEP_CODE, stepOfCode, wrapMessage,
} from './gathering-agent.js';
import { kstLabel, nudgeMessage, SIGNAL_TYPE } from './gathering-helper.js';
import { GatheringHelperService, RECRUIT_NUDGE } from './gathering-helper.service.js';
import { GatheringNotificationService } from './gathering-notification.service.js';
import { GatheringService, readGatheringRequest } from './gathering.service.js';

/** 해피가 스스로(배치) 한 일 표시 — 진행표에서 "해피가 알아서"로 보인다 */
const AUTO_MARK = ' · 해피가 알아서';
const NEXT_PREVIEW = '지난 정보로 새 모임 폼을 채워 둘게요. 날짜만 고르면 돼요.';
const ENTRUST_STATUSES = ['RECRUITING', 'RECRUITMENT_CLOSED', 'SCHEDULED', 'ONGOING'];
const HOUR = 3_600_000;

/** 화면에 보이는 한국 시각(created_at은 UTC로 저장된다) */
const kstAt = (d: Date) => kstLabel(new Date(d.getTime() + 9 * HOUR));

/**
 * 해피 에이전트 — 맡기기 + 진행표(PLANNING_happy-agent.md). 표를 늘리지 않는다:
 * 맡긴 일 = 모임장 알림 한 줄(AGENT_JOB, 늘 읽음, related_post_id = 설정 비트), 한 일 = AGENT_DONE(단계 번호),
 * 확인 요청 = AGENT_ASK(단계마다 한 번). 판단은 규칙(gathering-agent.ts)만, 보내는 글도 규칙 문구 — 모델을 부르지 않는다.
 */
@Injectable()
export class GatheringAgentService {
  private readonly log = new Logger('GatheringAgent');
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: GatheringNotificationService,
    private readonly limits: SharedLimitService,
    private readonly helper: GatheringHelperService,
    private readonly gatherings: GatheringService,
  ) {}

  /* ── 한 줄 → 계획 ───────────────────────────────── */

  private async pastOf(memberId: bigint) {
    const rows = await this.prisma.gatherings.findMany({
      where: { created_by: memberId }, orderBy: { start_date_time: 'desc' }, take: 20,
      select: { start_date_time: true, end_date_time: true, max_participants: true, location: true },
    });
    return memoryFrom(rows.map((r) => ({ start: r.start_date_time, end: r.end_date_time, maxParticipants: r.max_participants, location: r.location })));
  }

  /** POST /api/gatherings/agent/plan — 규칙만 쓰고 저장하지 않는다 */
  async plan(memberId: number, text: string): Promise<AgentPlanResult> {
    if (!(await this.limits.allow(`agent-plan:${memberId}`, 30, 600))) throw AppError.status(429, '잠시 후 다시 적어 주세요.');
    const memory = await this.pastOf(BigInt(memberId));
    const d = parseGoal(text, wallClockNow(), memory);
    const draft: AgentDraft = {
      title: d.title, location: d.location, startDateTime: localDateTime(d.start)!, endDateTime: localDateTime(d.end)!,
      recruitmentEndDateTime: localDateTime(d.recruitEnd)!, maxParticipants: d.maxParticipants, minParticipants: d.minParticipants,
      shootTheme: d.shootTheme, description: d.description, guessed: d.guessed, missing: d.missing,
    };
    const steps: AgentPlanStep[] = [
      { key: 'OPEN', label: '모임 열기', when: '맡기면 바로', mode: 'DONE' },
      { key: 'FIRST_NUDGE', label: '팔로워·지난 참여자에게 알리기', when: '연 뒤 확인을 받고', mode: 'ASK' },
      { key: 'RECRUIT_AGAIN', label: '자리가 남으면 한 번 더 알리기', when: '모집 마감 48시간 전', mode: 'AUTO' },
      { key: 'ANSWER', label: '참여자 질문에 답하기(모르면 넘겨요)', when: '모임 끝까지', mode: 'AUTO' },
      { key: 'CLOSE', label: '모집 마감', when: kstLabel(d.recruitEnd), mode: 'AUTO' },
      { key: 'DAY_BEFORE', label: '참여자에게 전날 안내', when: '시작 하루 전', mode: 'AUTO' },
      { key: 'WRAP', label: '끝난 뒤 고마움·앨범 안내', when: '끝나면 확인을 받고', mode: 'ASK' },
      { key: 'NEXT', label: '같은 모임 다시 열기 제안', when: '끝나면 확인을 받고', mode: 'ASK' },
    ];
    const questions = d.missing.includes('location') ? ['어디서 모일까요? 장소를 적어 주세요.'] : [];
    return { draft, steps, memory: memoryLines(memory), questions };
  }

  /** POST /api/gatherings/agent — 계획대로 모임을 만들고 맡긴다(하루 5번) */
  async start(memberId: number, goal: string, draft: Record<string, unknown>, auto: AgentAuto) {
    if (!(await this.limits.allow(`agent-start:${memberId}`, 5, 86_400))) throw AppError.status(429, '해피에게는 하루 5개까지 맡길 수 있어요.');
    const req = readGatheringRequest({
      title: draft.title, location: draft.location, description: draft.description, shootTheme: draft.shootTheme,
      startDateTime: draft.startDateTime, endDateTime: draft.endDateTime, recruitmentEndDateTime: draft.recruitmentEndDateTime,
      maxParticipants: draft.maxParticipants, minParticipants: draft.minParticipants, beginnerFriendly: true,
    });
    if (req.startDateTime && req.startDateTime.getTime() <= wallClockNow().getTime() + HOUR) {
      throw AppError.status(400, '시작 시각은 지금부터 1시간 뒤 이후로 골라 주세요.');
    }
    if (req.maxParticipants != null && (req.maxParticipants < 2 || req.maxParticipants > 100)) throw AppError.status(400, '인원은 2~100명으로 정해 주세요.');
    const created = (await this.gatherings.create(memberId, req)) as { id: number };
    const g = await this.load(created.id);
    await this.createJob(g, goal, auto);
    this.log.log(`[AGENT] 맡기기(새 모임) gathering=${g.id} by=${memberId}`);
    return { gatheringId: Number(g.id), board: await this.boardOf(g) };
  }

  /* ── 맡긴 일 상태 ───────────────────────────────── */

  private async load(id: number) {
    const g = await this.prisma.gatherings.findUnique({ where: { id: BigInt(id) } });
    if (!g) throw AppError.status(404, '모임을 찾을 수 없습니다.');
    return g;
  }

  private async own(id: number, memberId: number) {
    const g = await this.load(id);
    if (g.created_by !== BigInt(memberId)) throw AppError.status(403, '모임을 만든 사람만 해피에게 맡길 수 있어요.');
    return g;
  }

  private job(g: gatherings) {
    return this.prisma.gathering_notifications.findFirst({ where: { gathering_id: g.id, member_id: g.created_by, type: AGENT_JOB }, orderBy: { id: 'asc' } });
  }

  private async createJob(g: gatherings, goal: string | null, auto: AgentAuto) {
    // 두 번 눌러도 한 줄만 — 짧은 틈을 잠근다
    if (!(await this.limits.allow(`agent-job:${g.id}`, 1, 60)) || (await this.job(g))) throw AppError.status(409, '이미 해피에게 맡긴 모임이에요.');
    const flags: AgentFlags = { recruitAgain: auto.recruitAgain, dayBefore: auto.dayBefore, paused: false, finished: false, skipped: [] };
    await this.prisma.gathering_notifications.create({ data: {
      member_id: g.created_by, gathering_id: g.id, type: AGENT_JOB, message: (goal?.trim() || g.title).slice(0, 300),
      related_post_id: encodeFlags(flags), is_read: true, created_at: now(),
    } });
  }

  private async saveFlags(job: gathering_notifications, flags: AgentFlags) {
    await this.prisma.gathering_notifications.update({ where: { id: job.id }, data: { related_post_id: encodeFlags(flags), is_read: true } });
  }

  private async records(g: gatherings): Promise<AgentRecords & { logs: gathering_notifications[]; nudgeCount: number }> {
    const [logs, firstNudge, nudgeCount, dayCount, questions] = await Promise.all([
      this.prisma.gathering_notifications.findMany({ where: { gathering_id: g.id, member_id: g.created_by, type: AGENT_DONE }, orderBy: { id: 'asc' } }),
      this.prisma.gathering_notifications.findFirst({ where: { gathering_id: g.id, type: RECRUIT_NUDGE }, orderBy: { id: 'asc' }, select: { created_at: true } }),
      this.helper.sentCount(g),
      this.prisma.gathering_notifications.count({ where: { gathering_id: g.id, type: DAY_REMINDER } }),
      this.prisma.gathering_notifications.count({ where: { gathering_id: g.id, member_id: g.created_by, type: AGENT_QUESTION } }),
    ]);
    const done = new Map<number, Date>();
    for (const l of logs) if (l.related_post_id != null && !done.has(Number(l.related_post_id))) done.set(Number(l.related_post_id), l.created_at);
    return { done, nudgeAt: firstNudge?.created_at ?? null, dayReminderSent: dayCount > 0, questions, logs, nudgeCount };
  }

  private canEntrust(g: gatherings) {
    return ENTRUST_STATUSES.includes(g.status) || (g.status === 'ENDED' && g.end_date_time.getTime() > wallClockNow().getTime() - 7 * 24 * HOUR);
  }

  private async participants(g: gatherings) {
    return (await this.prisma.gathering_participants.findMany({ where: { gathering_id: g.id, status: 'PARTICIPATING' }, select: { member_id: true } }))
      .map((p) => p.member_id).filter((m) => m !== g.created_by);
  }

  /** 단계 하나의 받는 사람·보낼 글 */
  private async action(g: gatherings, step: ActionStep, f: Awaited<ReturnType<GatheringHelperService['facts']>>) {
    const owner = await this.prisma.members.findUnique({ where: { id: g.created_by }, select: { name: true } });
    switch (step) {
      case 'FIRST_NUDGE': return { to: await this.helper.recipients(g), text: nudgeMessage(f, owner?.name ?? null), type: RECRUIT_NUDGE, label: '알리기' };
      case 'RECRUIT_AGAIN': return { to: await this.helper.recipients(g), text: recruitAgainMessage(f, owner?.name ?? null), type: RECRUIT_AGAIN, label: '한 번 더 알리기' };
      case 'DAY_BEFORE': return { to: await this.participants(g), text: dayBeforeMessage(f), type: DAY_REMINDER, label: '안내 보내기' };
      case 'WRAP': return { to: await this.participants(g), text: wrapMessage(f), type: GATHERING_WRAP, label: '고마움 보내기' };
      case 'NEXT': {
        // "다음에도 갈래요"를 누른 사람 수를 함께 보여 준다(해피 카드의 모임장 안내를 진행표가 대신하므로)
        const want = (await this.prisma.gathering_notifications.findMany({
          where: { gathering_id: g.id, member_id: g.created_by, type: SIGNAL_TYPE.NEXT, related_post_id: { not: null } },
          distinct: ['related_post_id'], select: { related_post_id: true },
        })).length;
        return { to: [] as bigint[], text: want ? `${NEXT_PREVIEW} 다음에도 오고 싶다는 분이 ${want}명 있어요.` : NEXT_PREVIEW, type: null, label: '새 모임 열기' };
      }
    }
  }

  private doneText(step: ActionStep, n: number) {
    switch (step) {
      case 'FIRST_NUDGE': return `팔로워·지난 참여자 ${n}명에게 알렸어요`;
      case 'RECRUIT_AGAIN': return `아직 답 없는 ${n}명에게 한 번 더 알렸어요`;
      case 'DAY_BEFORE': return `참여자 ${n}명에게 전날 안내를 보냈어요`;
      case 'WRAP': return `참여자 ${n}명에게 고마움·앨범 안내를 보냈어요`;
      case 'NEXT': return '같은 모임 다시 열기를 시작했어요';
    }
  }

  private async logDone(g: gatherings, step: ActionStep, n: number, automatic: boolean) {
    // 자동으로 한 일은 읽지 않음으로 남겨 모임장 배지에 보이게, 직접 누른 일은 읽음
    await this.prisma.gathering_notifications.create({ data: {
      member_id: g.created_by, gathering_id: g.id, type: AGENT_DONE, message: `'${g.title}' ${this.doneText(step, n)}${automatic ? AUTO_MARK : ''}`.slice(0, 300),
      related_post_id: BigInt(STEP_CODE[step]), is_read: !automatic, created_at: now(),
    } });
  }

  /**
   * 한 단계를 실행한다. automatic=true(배치)는 감시 규칙의 밤 시간 보류를 따른다.
   * 반환: 보낸 수, 보류면 null.
   */
  private async run(g: gatherings, step: ActionStep, flags: AgentFlags, automatic: boolean): Promise<number | null> {
    const f = await this.helper.facts(g);
    const a = await this.action(g, step, f);
    const owner = await this.prisma.members.findUnique({ where: { id: g.created_by }, select: { status: true } });
    if (step !== 'NEXT') {
      const reason = agentGuard({ automatic, now: wallClockNow(), ownerStatus: owner?.status ?? null, recipientCount: a.to.length, paused: flags.paused });
      if (reason?.startsWith('HOLD')) return null;
      if (reason === '보낼 사람이 없어요.') {
        // 받을 사람이 없으면 보낼 일도 없다 — 했다고 적고 넘어간다(같은 확인을 다시 묻지 않게)
        await this.logDone(g, step, 0, automatic);
        return 0;
      }
      if (reason) throw AppError.status(409, reason);
    } else if (owner?.status !== 'ACTIVE') {
      throw AppError.status(409, '모임장 계정을 쓸 수 없어 해피가 멈췄어요.');
    }
    if (!(await this.limits.allow(`agent-run:${g.id}:${step}`, 1, 3600))) throw AppError.status(409, '방금 처리했어요.');
    if (a.type) await this.notifications.notifyManySafe(a.to, g.id, a.type, a.text);
    await this.logDone(g, step, a.to.length, automatic);
    this.log.log(`[AGENT] ${step} gathering=${g.id} ${a.to.length}명${automatic ? ' (자동)' : ''}`);
    return a.to.length;
  }

  /* ── 진행표 ───────────────────────────────── */

  private async boardOf(g: gatherings): Promise<AgentBoard> {
    const [job, memory, owner] = await Promise.all([
      this.job(g), this.pastOf(g.created_by), this.prisma.members.findUnique({ where: { id: g.created_by }, select: { status: true } }),
    ]);
    const mem = memoryLines(memory);
    if (!job) {
      return {
        entrusted: false, canEntrust: this.canEntrust(g), status: null, stoppedReason: null, goal: null,
        auto: { recruitAgain: true, dayBefore: true }, confirms: [], done: [], todo: [], memory: mem, questionCount: 0,
      };
    }
    const flags = decodeFlags(job.related_post_id);
    const f = await this.helper.facts(g);
    const rec = await this.records(g);
    const steps = agentSteps(f, job.created_at, flags, rec, wallClockNow());
    const finished = flags.finished || agentFinished(steps);
    const stoppedReason = owner?.status !== 'ACTIVE' ? '모임장 계정을 쓸 수 없어 해피가 멈췄어요.' : null;
    const status: AgentBoard['status'] = finished ? 'DONE' : flags.paused ? 'PAUSED' : 'ACTIVE';

    const confirms: AgentConfirm[] = [];
    if (status === 'ACTIVE' && !stoppedReason) {
      for (const s of steps) {
        if (s.state !== 'CONFIRM') continue;
        const step = s.key as ActionStep;
        const a = await this.action(g, step, f);
        confirms.push({
          step, title: s.label, preview: a.text, recipientCount: a.to.length,
          actionLabel: step === 'NEXT' ? a.label : a.to.length ? `${a.to.length}명에게 ${a.label}` : a.label,
        });
      }
    }

    const done: AgentLogItem[] = [{ step: 'OPEN', text: '모임을 열고 해피에게 맡겼어요', at: kstAt(job.created_at), automatic: false }];
    if (rec.nudgeAt && !rec.done.has(STEP_CODE.FIRST_NUDGE)) {
      done.push({ step: 'FIRST_NUDGE', text: `팔로워·지난 참여자 ${rec.nudgeCount}명에게 알렸어요`, at: kstAt(rec.nudgeAt), automatic: false });
    }
    for (const l of rec.logs) {
      const step = l.related_post_id == null ? null : stepOfCode(Number(l.related_post_id));
      if (!step) continue;
      const automatic = l.message.endsWith(AUTO_MARK);
      const text = l.message.replace(`'${g.title}' `, '').replace(AUTO_MARK, '');
      done.push({ step, text, at: kstAt(l.created_at), automatic });
    }

    const todo: AgentTodo[] = status === 'DONE' ? [] : steps
      .filter((s) => s.state === 'LATER' || s.state === 'DUE' || s.state === 'ONGOING')
      .map((s) => ({ step: s.key, label: s.label, when: s.when, mode: s.auto || s.key === 'CLOSE' || s.key === 'ANSWER' ? 'AUTO' : 'ASK' }));

    return {
      // 이미 연 모임을 맡기면 목표가 제목과 같다 — 같은 글을 두 번 보여 주지 않는다
      entrusted: true, canEntrust: false, status, stoppedReason, goal: job.message === g.title ? null : job.message,
      auto: { recruitAgain: flags.recruitAgain, dayBefore: flags.dayBefore },
      confirms, done, todo, memory: mem, questionCount: rec.questions,
    };
  }

  /** GET /api/gatherings/{id}/agent — 모임장만 */
  async board(id: number, memberId: number) {
    return this.boardOf(await this.own(id, memberId));
  }

  /** POST /api/gatherings/{id}/agent — 이미 연 모임 맡기기 */
  async entrust(id: number, memberId: number, goal: string | null, auto: AgentAuto) {
    const g = await this.own(id, memberId);
    if (!this.canEntrust(g)) throw AppError.status(400, '끝난 지 일주일이 지난 모임은 맡길 수 없어요.');
    await this.createJob(g, goal, auto);
    this.log.log(`[AGENT] 맡기기 gathering=${g.id} by=${memberId}`);
    return this.boardOf(g);
  }

  /** PUT /api/gatherings/{id}/agent — 멈추기·다시 맡기기·자동 범위 */
  async update(id: number, memberId: number, status: 'ACTIVE' | 'PAUSED' | null, auto: Partial<AgentAuto>) {
    const g = await this.own(id, memberId);
    const job = await this.job(g);
    if (!job) throw AppError.status(404, '해피에게 맡긴 모임이 아니에요.');
    const flags = decodeFlags(job.related_post_id);
    if (status) flags.paused = status === 'PAUSED';
    if (auto.recruitAgain != null) flags.recruitAgain = auto.recruitAgain;
    if (auto.dayBefore != null) flags.dayBefore = auto.dayBefore;
    await this.saveFlags(job, flags);
    this.log.log(`[AGENT] 설정 gathering=${g.id} paused=${flags.paused} auto=${flags.recruitAgain}/${flags.dayBefore}`);
    return this.boardOf(g);
  }

  /** POST /api/gatherings/{id}/agent/confirm — 확인 카드에서 보내기(DO) 또는 안 함(SKIP) */
  async confirm(id: number, memberId: number, step: ActionStep, action: 'DO' | 'SKIP'): Promise<AgentConfirmResult> {
    const g = await this.own(id, memberId);
    const job = await this.job(g);
    if (!job) throw AppError.status(404, '해피에게 맡긴 모임이 아니에요.');
    const flags = decodeFlags(job.related_post_id);
    if (flags.paused) throw AppError.status(409, '해피가 멈춰 있어요. 다시 맡긴 뒤 눌러 주세요.');
    const steps = agentSteps(await this.helper.facts(g), job.created_at, flags, await this.records(g), wallClockNow());
    const s = steps.find((x) => x.key === step);
    if (!s || (s.state !== 'CONFIRM' && s.state !== 'DUE')) throw AppError.status(409, '지금 할 일이 아니에요. 화면을 새로 고쳐 주세요.');
    let sent = 0;
    let link: string | null = null;
    if (action === 'SKIP') {
      flags.skipped = [...new Set([...flags.skipped, step])];
      await this.saveFlags(job, flags);
    } else {
      sent = (await this.run(g, step, flags, false)) ?? 0;
      if (step === 'NEXT') link = `/gatherings/new?from=${g.id}`;
    }
    return { board: await this.boardOf(g), sent, link };
  }

  /* ── 질문 넘기기 ───────────────────────────────── */

  /**
   * 해피가 답을 몰랐을 때(묻기 NONE) — 맡긴 모임이고 묻는 사람이 참여·대기 중이면 모임장에게 질문을 넘긴다.
   * 묻는 사람 이름·id는 남기지 않는다. 모임당 하루 10개, 한 사람 하루 3개.
   */
  async forwardQuestion(id: number, askerId: number, question: string): Promise<boolean> {
    try {
      const g = await this.prisma.gatherings.findUnique({ where: { id: BigInt(id) } });
      if (!g || g.created_by === BigInt(askerId) || g.status === 'ENDED') return false;
      const job = await this.job(g);
      if (!job) return false;
      const flags = decodeFlags(job.related_post_id);
      if (flags.paused || flags.finished) return false;
      const member = await this.prisma.gathering_participants.findFirst({
        where: { gathering_id: g.id, member_id: BigInt(askerId), status: { in: ['PARTICIPATING', 'WAITING'] } }, select: { id: true },
      });
      if (!member) return false;
      if (!(await this.limits.allow(`agent-q:${g.id}:${askerId}`, 3, 86_400))) return false;
      if (!(await this.limits.allow(`agent-q:${g.id}`, 10, 86_400))) return false;
      await this.notifications.notifySafe(g.created_by, g.id, AGENT_QUESTION, questionMessage(g.title, question));
      this.log.log(`[AGENT] 질문 넘김 gathering=${g.id}`);
      return true;
    } catch (e) {
      this.log.warn(`[AGENT] 질문 넘기기 실패 gathering=${id}: ${(e as Error).message}`);
      return false;
    }
  }

  /* ── 배치(5분) ───────────────────────────────── */

  /** 맡긴 모임마다 때가 된 자동 단계를 하고, 확인이 필요한 단계는 모임장에게 한 번 알린다 */
  async runDue() {
    const jobs = await this.prisma.gathering_notifications.findMany({ where: { type: AGENT_JOB }, orderBy: { id: 'desc' }, take: 1000 });
    for (const job of jobs) {
      try {
        const flags = decodeFlags(job.related_post_id);
        if (flags.paused || flags.finished) continue;
        const g = await this.prisma.gatherings.findUnique({ where: { id: job.gathering_id } });
        if (!g || g.created_by !== job.member_id) continue;
        const steps = agentSteps(await this.helper.facts(g), job.created_at, flags, await this.records(g), wallClockNow());
        if (agentFinished(steps)) {
          await this.saveFlags(job, { ...flags, finished: true });
          continue;
        }
        await this.runSteps(g, steps, flags);
      } catch (e) {
        this.log.error(`[AGENT] 배치 실패 job=${job.id}: ${(e as Error).message}`);
      }
    }
  }

  private async runSteps(g: gatherings, steps: AgentStepView[], flags: AgentFlags) {
    const owner = await this.prisma.members.findUnique({ where: { id: g.created_by }, select: { status: true } });
    if (owner?.status !== 'ACTIVE') return; // 정지·탈퇴한 모임장의 일은 멈춘다
    const night = agentGuard({ automatic: true, now: wallClockNow(), ownerStatus: 'ACTIVE', recipientCount: 1, paused: false })?.startsWith('HOLD');
    for (const s of steps) {
      if (!ACTION_STEPS.includes(s.key as ActionStep)) continue;
      const step = s.key as ActionStep;
      if (s.state === 'DUE') {
        try {
          await this.run(g, step, flags, true);
        } catch (e) {
          this.log.warn(`[AGENT] ${step} 건너뜀 gathering=${g.id}: ${(e as Error).message}`);
        }
      } else if (s.state === 'CONFIRM' && !night && !(step === 'NEXT' && wallClockNow().getTime() < g.end_date_time.getTime() + NEXT_ASK_AFTER)) {
        const asked = await this.prisma.gathering_notifications.count({
          where: { gathering_id: g.id, member_id: g.created_by, type: AGENT_ASK, related_post_id: BigInt(STEP_CODE[step]) },
        });
        if (!asked) {
          await this.notifications.notifySafe(g.created_by, g.id, AGENT_ASK,
            `'${g.title}' 해피가 확인을 기다려요: ${s.label}`.slice(0, 300), STEP_CODE[step]);
        }
      }
    }
  }
}
