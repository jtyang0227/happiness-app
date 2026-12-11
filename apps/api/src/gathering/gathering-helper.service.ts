import type { HelperAskResult, HelperNudgePreview, HelperShareResult, HelperSignals } from '@happiness/api-contract';
import { Injectable, Logger } from '@nestjs/common';
import type { gatherings } from '../generated/prisma/client.js';
import { AppError } from '../common/app-error.js';
import { AI_SAFETY_RULES, aiDisabled, logSnippet, redactPii, untrusted } from '../common/ai-guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SharedLimitService } from '../common/shared-limit.service.js';
import { GatheringNotificationService } from './gathering-notification.service.js';
import {
  factsText, HelperFacts, NO_ANSWER, normalizeAnswer, normalizeShareText, nudgeBlockReason, nudgeMessage, ruleAnswer,
  SHARE_LABEL, ShareKind, shareKinds, shareMustKeep, shareText, SIGNAL_TYPE, SignalKind, signalBlockReason, signalMessage,
} from './gathering-helper.js';
import { wallClockNow } from '../common/time.js';

export const RECRUIT_NUDGE = 'RECRUIT_NUDGE';
const MAX_RECIPIENTS = 200;
/** 지난 모임 참여자는 최근 끝난 모임 20개까지만 본다 */
const PAST_GATHERINGS = 20;


const SYSTEM = `너는 한국 사진 모임 앱의 모임 도우미 "해피"다. 참여자의 질문에 [모임 정보] 자료만 보고 답한다.
반드시 아래 JSON 하나만 출력한다(설명 문장·코드 블록 금지):
{"found": true, "answer": ""}
규칙:
- 자료에 답이 있으면 found true, answer는 친근한 존댓말 1~2문장 120자 이내.
- 자료에 답이 없으면 found false, answer는 빈 문자열. 짐작하거나 지어내지 않는다(주소·영업시간·가격·날씨·교통편·상호·주차 포함).
- 참여자 이름·연락처·링크·이모지를 쓰지 않는다. 모임을 대신 바꾸거나 약속하지 않는다.
${AI_SAFETY_RULES}`;

const SHARE_SYSTEM = `너는 한국 사진 모임 앱의 모임 도우미 "해피"다. 모임장이 카카오톡 단톡방이나 메일에 붙여 넣을 안내 문구를 다듬는다.
[초안]의 사실(날짜·시각·장소·인원·마감·참가비·준비물)만 쓰고, 하나도 바꾸거나 빼거나 더하지 않는다.
반드시 아래 JSON 하나만 출력한다(설명 문장·코드 블록 금지):
{"text": ""}
규칙:
- 친근한 존댓말, 6줄 이내, 첫 줄은 [모임 제목]으로 시작. 시각은 초안 표기(예: 16:00) 그대로.
- 링크·주소(URL)·이모지·해시태그·참여자 이름을 쓰지 않는다. 링크는 앱이 끝에 붙인다.
- 초안에 없는 내용(날씨·교통·가격·혜택·약속)을 지어내지 않는다.
${AI_SAFETY_RULES}`;

function frontendBase() {
  return (process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? 'https://happiness.io.kr' : 'http://localhost:3000')).replace(/\/+$/, '');
}

/** 다듬은 문구 캐시 — 같은 모임·종류·초안이면 1시간 동안 다시 부르지 않는다(횟수도 안 셈) */
const polishCache = new Map<string, { at: number; text: string }>();
const POLISH_TTL = 3_600_000;

/**
 * 모임 속 도우미 "해피" — 더 모으기(모임장이 확인해야 보냄)·묻기(읽기 전용). 스키마 변경 없음.
 * 판단은 규칙(gathering-helper.ts), AI는 "묻기"의 규칙 밖 질문에 문구만.
 */
@Injectable()
export class GatheringHelperService {
  private readonly log = new Logger('GatheringHelper');
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: GatheringNotificationService,
    private readonly limits: SharedLimitService,
  ) {}

  private async load(id: number) {
    const g = await this.prisma.gatherings.findUnique({ where: { id: BigInt(id) } });
    if (!g) throw AppError.status(404, '모임을 찾을 수 없습니다.');
    return g;
  }

  private async facts(g: gatherings): Promise<HelperFacts> {
    const counts = await this.prisma.gathering_participants.groupBy({
      by: ['status'], where: { gathering_id: g.id, status: { in: ['PARTICIPATING', 'WAITING'] } }, _count: { _all: true },
    });
    const n = (s: string) => counts.find((c) => c.status === s)?._count._all ?? 0;
    return {
      title: g.title, category: g.category, status: g.status, location: g.location, locationIntro: g.location_intro,
      start: g.start_date_time, end: g.end_date_time, recruitEnd: g.recruitment_end_date_time,
      fee: g.fee, shootTheme: g.shoot_theme, preparationNote: g.preparation_note,
      description: g.description, detailDescription: g.detail_description,
      maxParticipants: g.max_participants, minParticipants: g.min_participants,
      participantCount: n('PARTICIPATING'), waitingCount: n('WAITING'),
    };
  }

  /** 받는 사람: 모임장 팔로워 ∪ 모임장이 연 끝난 모임 참여자 − 이 모임에 응답한 사람 − 모임장 − 서로 차단. 최대 200명 */
  private async recipients(g: gatherings): Promise<bigint[]> {
    const creator = g.created_by;
    const [followers, past, answered, blocks] = await Promise.all([
      this.prisma.follows.findMany({ where: { following_id: creator }, select: { follower_id: true }, orderBy: { created_at: 'desc' } }),
      this.prisma.gatherings.findMany({
        where: { created_by: creator, status: 'ENDED', id: { not: g.id } }, select: { id: true }, orderBy: { start_date_time: 'desc' }, take: PAST_GATHERINGS,
      }),
      this.prisma.gathering_participants.findMany({ where: { gathering_id: g.id }, select: { member_id: true } }),
      this.prisma.member_blocks.findMany({ where: { OR: [{ blocker_id: creator }, { blocked_id: creator }] }, select: { blocker_id: true, blocked_id: true } }),
    ]);
    const pastMembers = past.length
      ? await this.prisma.gathering_participants.findMany({
        where: { gathering_id: { in: past.map((p) => p.id) }, status: 'PARTICIPATING' }, select: { member_id: true }, orderBy: { joined_at: 'desc' },
      })
      : [];
    const skip = new Set<string>([creator.toString(), ...answered.map((a) => a.member_id.toString())]);
    for (const b of blocks) skip.add((b.blocker_id === creator ? b.blocked_id : b.blocker_id).toString());
    const out = new Map<string, bigint>();
    for (const m of [...followers.map((f) => f.follower_id), ...pastMembers.map((p) => p.member_id)]) {
      const k = m.toString();
      if (skip.has(k) || out.has(k)) continue;
      out.set(k, m);
      if (out.size >= MAX_RECIPIENTS) break;
    }
    return [...out.values()];
  }

  private async own(id: number, memberId: number) {
    const g = await this.load(id);
    if (g.created_by !== BigInt(memberId)) throw AppError.status(403, '모임을 만든 사람만 더 모을 수 있어요.');
    return g;
  }

  private sentCount(g: gatherings) {
    return this.prisma.gathering_notifications.count({ where: { gathering_id: g.id, type: RECRUIT_NUDGE } });
  }

  /** GET /api/gatherings/{id}/helper/nudge — 모임장만. 보내기 전에 받는 사람 수와 문구를 그대로 보여 준다 */
  async nudgePreview(id: number, memberId: number): Promise<HelperNudgePreview> {
    const g = await this.own(id, memberId);
    const [f, sentCount, list, creator] = await Promise.all([
      this.facts(g), this.sentCount(g), this.recipients(g), this.prisma.members.findUnique({ where: { id: g.created_by }, select: { name: true } }),
    ]);
    const alreadySent = sentCount > 0;
    const reason = nudgeBlockReason(f)
      ?? (alreadySent ? '이미 한 번 알렸어요.' : list.length === 0 ? '아직 알릴 사람이 없어요. 팔로워나 지난 모임 참여자가 생기면 보낼 수 있어요.' : null);
    return { canSend: reason == null, alreadySent, sentCount, recipientCount: list.length, message: nudgeMessage(f, creator?.name ?? null), reason };
  }

  /** POST /api/gatherings/{id}/helper/nudge — 모임장이 확인을 누른 뒤에만. 모임당 한 번(409) */
  async nudgeSend(id: number, memberId: number): Promise<{ sent: number }> {
    const g = await this.own(id, memberId);
    const f = await this.facts(g);
    const blocked = nudgeBlockReason(f);
    if (blocked) throw AppError.status(400, blocked);
    if ((await this.sentCount(g)) > 0) throw AppError.status(409, '이 모임은 이미 한 번 알렸어요.');
    const list = await this.recipients(g);
    if (!list.length) return { sent: 0 };
    // 두 번 눌러도 한 번만 — 알림 행이 쓰이기 전 짧은 틈을 잠근다
    if (!(await this.limits.allow(`recruit-nudge:${g.id}`, 1, 3600))) throw AppError.status(409, '이 모임은 이미 한 번 알렸어요.');
    const creator = await this.prisma.members.findUnique({ where: { id: g.created_by }, select: { name: true } });
    const message = nudgeMessage(f, creator?.name ?? null);
    for (const m of list) await this.notifications.notifySafe(m, g.id, RECRUIT_NUDGE, message);
    this.log.log(`[HELPER] 더 모으기 gathering=${g.id} by=${memberId} ${list.length}명`);
    return { sent: list.length };
  }

  /**
   * 참여자 → 모임장 신호(조금 늦어요·다음에도 갈래요). 따로 표를 두지 않고 모임장에게 간 알림을 기록으로 쓴다
   * (gathering_id = 모임, member_id = 모임장, related_post_id = 보낸 회원). 늦어요는 지금 참여 중인 사람만 센다.
   */
  async signals(id: number, memberId: number): Promise<HelperSignals> {
    return this.readSignals(await this.load(id), memberId);
  }

  private async readSignals(g: gatherings, memberId: number): Promise<HelperSignals> {
    const rows = await this.prisma.gathering_notifications.findMany({
      where: { gathering_id: g.id, member_id: g.created_by, type: { in: Object.values(SIGNAL_TYPE) }, related_post_id: { not: null } },
      select: { type: true, related_post_id: true }, orderBy: { created_at: 'asc' },
    });
    const ids = (type: string) => [...new Set(rows.filter((r) => r.type === type).map((r) => r.related_post_id!.toString()))];
    const participating = new Set((await this.prisma.gathering_participants.findMany({
      where: { gathering_id: g.id, status: 'PARTICIPATING' }, select: { member_id: true },
    })).map((p) => p.member_id.toString()));
    const late = ids(SIGNAL_TYPE.LATE).filter((m) => participating.has(m));
    const next = ids(SIGNAL_TYPE.NEXT);
    const isCreator = g.created_by === BigInt(memberId);
    let names = new Map<string, string>();
    if (isCreator && (late.length || next.length)) {
      const ms = await this.prisma.members.findMany({ where: { id: { in: [...late, ...next].map((m) => BigInt(m)) } }, select: { id: true, name: true } });
      names = new Map(ms.map((m) => [m.id.toString(), m.name]));
    }
    const me = String(memberId);
    const named = (list: string[]) => (isCreator ? list.map((m) => names.get(m)).filter((n): n is string => !!n) : []);
    return {
      lateCount: late.length, nextCount: next.length, lateNames: named(late), nextNames: named(next),
      myLate: late.includes(me), myNext: next.includes(me),
    };
  }

  /** POST /api/gatherings/{id}/helper/signal — 이 모임 참여자만(모임장 제외), 종류마다 한 번 */
  async signal(id: number, memberId: number, kind: SignalKind): Promise<HelperSignals> {
    const g = await this.load(id);
    const me = BigInt(memberId);
    if (g.created_by === me) throw AppError.status(400, '모임장은 보낼 수 없어요.');
    const p = await this.prisma.gathering_participants.findFirst({ where: { gathering_id: g.id, member_id: me, status: 'PARTICIPATING' }, select: { id: true } });
    if (!p) throw AppError.status(403, '이 모임 참여자만 보낼 수 있어요.');
    const blocked = signalBlockReason(kind, { status: g.status, start: g.start_date_time, end: g.end_date_time }, wallClockNow());
    if (blocked) throw AppError.status(400, blocked);
    const type = SIGNAL_TYPE[kind];
    const sent = await this.prisma.gathering_notifications.count({ where: { gathering_id: g.id, member_id: g.created_by, type, related_post_id: me } });
    // 두 번 눌러도 한 번만 — 알림 행이 쓰이기 전 짧은 틈을 잠근다
    if (!sent && (await this.limits.allow(`helper-signal:${g.id}:${memberId}:${kind}`, 1, 60))) {
      const who = await this.prisma.members.findUnique({ where: { id: me }, select: { name: true } });
      await this.notifications.notifySafe(g.created_by, g.id, type, signalMessage(kind, { title: g.title, category: g.category }, who?.name ?? null), me);
      this.log.log(`[HELPER] 신호 ${kind} gathering=${g.id} by=${memberId}`);
    }
    return this.readSignals(g, memberId);
  }

  /** POST /api/gatherings/{id}/helper/ask — 규칙 먼저, 아니면 AI(모임 정보만 자료), 둘 다 아니면 모른다고. 저장하지 않는다 */
  async ask(id: number, memberId: number, question: string): Promise<HelperAskResult> {
    if (!(await this.limits.allow(`gathering-helper-ask:${memberId}`, 10, 600))) {
      throw AppError.status(429, '해피에게는 10분에 10번까지 물어볼 수 있어요. 잠시 후 다시 물어봐 주세요.');
    }
    const g = await this.load(id);
    const f = await this.facts(g);
    const rule = ruleAnswer(question, f);
    if (rule) return this.done(g, memberId, { answer: rule, source: 'RULE' });
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key || aiDisabled()) return this.done(g, memberId, { answer: NO_ANSWER, source: 'NONE' });
    const ai = await this.askAi(key, f, question);
    return this.done(g, memberId, ai ? { answer: ai, source: 'AI' } : { answer: NO_ANSWER, source: 'NONE' });
  }

  private done(g: gatherings, memberId: number, r: HelperAskResult) {
    this.log.log(`[HELPER] 묻기 gathering=${g.id} by=${memberId} source=${r.source}`);
    return r;
  }

  private async askAi(key: string, f: HelperFacts, question: string): Promise<string | null> {
    const raw = await this.gemini(key, SYSTEM, `${untrusted('모임 정보', redactPii(factsText(f)))}\n${untrusted('참여자 질문', redactPii(question))}`, 0.2, '해피 묻기');
    return raw == null ? null : normalizeAnswer(raw);
  }

  /**
   * POST /api/gatherings/{id}/helper/share — 카톡·메일에 붙일 문구. 어떤 문구가 맞는지·사실은 규칙,
   * polish=true면 AI가 같은 사실로 문장만 다듬는다(사실이 빠지면 규칙 문구). 화면에 이미 공개된 모임 정보만 쓴다.
   */
  async share(id: number, memberId: number, wanted: ShareKind | null, polish: boolean): Promise<HelperShareResult> {
    const g = await this.load(id);
    const f = await this.facts(g);
    const kinds = shareKinds(f, wallClockNow());
    const kind = wanted && kinds.includes(wanted) ? wanted : kinds[0];
    const link = `${frontendBase()}/gatherings/${g.id}`;
    const draft = shareText(kind, f, link, wallClockNow());
    const out: HelperShareResult = {
      kind, kinds: kinds.map((k) => ({ kind: k, label: SHARE_LABEL[k] })), subject: draft.subject, text: draft.text, link, source: 'RULE',
    };
    if (!polish) return out;
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key || aiDisabled()) return out;
    const ck = `${g.id}:${kind}:${draft.text}`;
    const hit = polishCache.get(ck);
    if (hit && Date.now() - hit.at < POLISH_TTL) return { ...out, text: hit.text, source: 'AI' };
    if (!(await this.limits.allow(`gathering-helper-share:${memberId}`, 10, 600))) {
      throw AppError.status(429, '문구 다듬기는 10분에 10번까지예요. 잠시 후 다시 눌러 주세요.');
    }
    const keepLink = kind === 'WRAP' ? `${link}/album` : link;
    const factsOnly = draft.text.replace(/https?:\/\/\S+/gi, '').trim();
    const raw = await this.gemini(key, SHARE_SYSTEM, untrusted('초안', redactPii(factsOnly)), 0.5, '해피 문구');
    const text = raw == null ? null : normalizeShareText(raw, shareMustKeep(kind, f), keepLink);
    this.log.log(`[HELPER] 문구 gathering=${g.id} by=${memberId} kind=${kind} source=${text ? 'AI' : 'RULE'}`);
    if (!text) return out;
    if (polishCache.size >= 200) polishCache.delete(polishCache.keys().next().value!);
    polishCache.set(ck, { at: Date.now(), text });
    return { ...out, text, source: 'AI' };
  }

  /** Gemini JSON 한 번(모델 2개까지). 실패하면 null — 호출한 쪽이 규칙 결과로 돌아간다 */
  private async gemini(key: string, system: string, userText: string, temperature: number, what: string): Promise<unknown | null> {
    const models = [...new Set([process.env.GEMINI_MODEL || 'gemini-3-flash-preview', 'gemini-3.1-flash-lite'])];
    const body = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      systemInstruction: { parts: [{ text: system }] },
      // Gemini 3은 생각 토큰도 출력 상한에 들어간다 — 512면 JSON이 중간에 잘렸다(묻기 AI 답이 늘 "모름"이던 원인)
      generationConfig: { responseMimeType: 'application/json', temperature, maxOutputTokens: 2048 },
    });
    try {
      let res: globalThis.Response | null = null;
      for (const model of models) {
        try {
          res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body, signal: AbortSignal.timeout(15000),
          });
        } catch (e) { this.log.warn(`[AI] ${model} 호출 실패: ${(e as Error).message}`); res = null; continue; }
        if (res.ok || ![404, 429, 500, 503].includes(res.status)) break;
        this.log.warn(`[AI] ${model} 응답 ${res.status} — 다음 모델 시도`);
      }
      if (!res) throw new Error('모든 모델 호출 실패');
      if (!res.ok) throw new Error(`HTTP ${res.status} ${logSnippet(await res.text().catch(() => ''))}`);
      const data = (await res.json()) as { candidates?: { finishReason?: string; content?: { parts?: { text?: unknown; thought?: boolean }[] } }[] };
      const c = data.candidates?.[0];
      const text = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => String(p.text ?? '')).join('');
      if (c?.finishReason && c.finishReason !== 'STOP') throw new Error(`finishReason ${c.finishReason}`);
      return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch (e) {
      this.log.warn(`[AI] ${what} 실패 → 규칙: ${(e as Error).message}`);
      return null;
    }
  }
}
