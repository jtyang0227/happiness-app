import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { isBlank, javaTrim, jsonBool, jsonInt, jsonLocalDateTime, jsonString } from '../common/json-body.js';
import { localDateTime, now, wallClockNow } from '../common/time.js';
import type { gathering_seat_plans, gatherings } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SharedLimitService } from '../common/shared-limit.service.js';
import { GatheringNotificationService } from './gathering-notification.service.js';
import { readVendorTime } from './vendor-time.js';

const bad = (m: string) => AppError.status(400, m);
const clean = (s: string) => javaTrim(s.replace(/<[^>]*>/g, ''));

export const PERFORMANCE = 'PERFORMANCE';
export const MAX_PHASES = 4;
export const MAX_SEAT_ITEMS = 5;
const MINUTE = 60000;
const HOUR = 60 * MINUTE;

export interface TicketPhaseInput { name: string; opensAt: Date }
export interface TicketInput {
  /** null = 보내지 않음(수정 시 그대로), 'OUTING' | 'PERFORMANCE' */
  category: 'OUTING' | 'PERFORMANCE' | null;
  ticketVendor: string | null;
  ticketUrl: string | null;
  /** null = 보내지 않음(수정 시 그대로), [] = 모두 지우기 */
  ticketPhases: TicketPhaseInput[] | null;
}

/**
 * 공연·전시 모임 입력 읽기(PLANNING_gathering-performance-ticket.md AC1) — 형식만 검사하고,
 * 모임 시작 시각과의 비교는 저장할 때(start를 알 때) 한다.
 */
export function readTicketInput(b: Record<string, unknown>): TicketInput {
  const rawCategory = jsonString(b.category, 'category');
  let category: TicketInput['category'] = null;
  if (rawCategory != null && !isBlank(rawCategory)) {
    const c = rawCategory.trim().toUpperCase();
    if (c !== 'OUTING' && c !== PERFORMANCE) throw bad('모임 종류는 출사 또는 공연·전시만 고를 수 있습니다.');
    category = c;
  }
  const vendor = jsonString(b.ticketVendor, 'ticketVendor');
  const ticketVendor = vendor == null ? null : clean(vendor);
  if (ticketVendor != null && ticketVendor.length > 50) throw bad('예매처 이름은 50자 이하로 적어 주세요.');
  const url = jsonString(b.ticketUrl, 'ticketUrl');
  const ticketUrl = url == null ? null : url.trim();
  if (ticketUrl) {
    if (ticketUrl.length > 500) throw bad('예매 링크는 500자 이하여야 합니다.');
    let ok = false;
    try { const u = new URL(ticketUrl); ok = u.protocol === 'http:' || u.protocol === 'https:'; } catch { ok = false; }
    if (!ok) throw bad('예매 링크는 http 또는 https 주소여야 합니다.');
  }
  let ticketPhases: TicketPhaseInput[] | null = null;
  if (b.ticketPhases !== undefined && b.ticketPhases !== null) {
    if (!Array.isArray(b.ticketPhases)) throw new Error('Cannot deserialize ticketPhases');
    if (b.ticketPhases.length > MAX_PHASES) throw bad(`예매 단계는 ${MAX_PHASES}개까지 적을 수 있습니다.`);
    ticketPhases = b.ticketPhases.map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      const name = clean(jsonString(o.name, 'name') ?? '');
      if (!name) throw bad('예매 단계 이름을 적어 주세요.');
      if (name.length > 30) throw bad('예매 단계 이름은 30자 이하로 적어 주세요.');
      const opensAt = jsonLocalDateTime(o.opensAt, 'opensAt');
      if (!opensAt) throw bad('예매 오픈 시각을 적어 주세요.');
      return { name, opensAt };
    });
  }
  return { category, ticketVendor, ticketUrl, ticketPhases };
}

export interface SeatItem { zone: string; note: string | null }

/** 오픈 알림 시점 — 하루 전(24h~1h)·1시간 전(1h~10m)·곧(10m 안). 기본은 모두 켬 */
export const ALERT_KINDS = ['DAY', 'HOUR', 'SOON'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
const ALERT_TYPE: Record<AlertKind, string> = { DAY: 'TICKET_OPEN_DAY', HOUR: 'TICKET_OPEN_HOUR', SOON: 'TICKET_OPEN_SOON' };

/** 예매 준비 체크리스트 항목(PLANNING_ticket-assist-v2.md P0-2) — 내 것만 저장 */
export const CHECKLIST_KEYS = ['LOGIN', 'VERIFY', 'PAYMENT', 'ROUND', 'TOGETHER', 'FANCLUB'] as const;
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number];

/** 예매 결과 — null = 아직. 사람이 예매처에서 직접 한 결과를 적는다 */
export const RESULT_STATES = ['GOT', 'FAILED', 'WAITING'] as const;
export type ResultState = (typeof RESULT_STATES)[number];
export interface SeatResult { state: ResultState; zone: string | null; count: number | null }

interface PlanJson { items: SeatItem[]; alerts: AlertKind[] | null; checklist: ChecklistKey[]; result: SeatResult | null; round: string | null; price: string | null }

/**
 * items_json 읽기 — 예전 형식은 우선순위 배열, 알림 설정이 생긴 뒤는 {items, alerts, checklist, result}.
 * 스키마를 바꾸지 않으려고 같은 칸에 함께 둔다. alerts null = 설정한 적 없음(기본 모두 켬).
 */
function readPlanJson(json: string | null): PlanJson {
  const empty: PlanJson = { items: [], alerts: null, checklist: [], result: null, round: null, price: null };
  if (!json) return empty;
  try {
    const v = JSON.parse(json);
    const obj = Array.isArray(v) ? null : v;
    const raw = Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : [];
    const items = raw.filter((x: any) => x && typeof x.zone === 'string').map((x: any) => ({ zone: x.zone, note: typeof x.note === 'string' ? x.note : null }));
    const alerts = Array.isArray(obj?.alerts) ? ALERT_KINDS.filter((k) => obj.alerts.includes(k)) : null;
    const checklist = Array.isArray(obj?.checklist) ? CHECKLIST_KEYS.filter((k) => obj.checklist.includes(k)) : [];
    const r = obj?.result;
    const result = r && (RESULT_STATES as readonly string[]).includes(r.state)
      ? { state: r.state as ResultState, zone: typeof r.zone === 'string' ? r.zone : null, count: typeof r.count === 'number' ? r.count : null }
      : null;
    const str = (x: unknown) => (typeof x === 'string' && x ? x : null);
    return { items, alerts, checklist, result, round: str(obj?.round), price: str(obj?.price) };
  } catch { return empty; }
}
/** 예전 형식(배열)과 호환 — 새 칸이 하나도 없으면 배열 그대로 쓴다 */
const writePlanJson = (p: PlanJson) =>
  JSON.stringify(p.alerts == null && p.checklist.length === 0 && p.result == null && p.round == null && p.price == null ? p.items : p);
const parseItems = (json: string | null): SeatItem[] => readPlanJson(json).items;
const alertsOf = (p: { items_json: string | null } | null | undefined): AlertKind[] => readPlanJson(p?.items_json ?? null).alerts ?? [...ALERT_KINDS];

/** 결과 입력 — null = 아직(지우기). 됐어요만 구역·매수를 받는다 */
function readResult(v: unknown): SeatResult | null {
  if (v === null) return null;
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Cannot deserialize result');
  const o = v as Record<string, unknown>;
  const state = (jsonString(o.state, 'state') ?? '').trim().toUpperCase();
  if (!(RESULT_STATES as readonly string[]).includes(state)) throw bad('결과는 됐어요·실패·취소표 기다려요 중에서 골라 주세요.');
  if (state !== 'GOT') return { state: state as ResultState, zone: null, count: null };
  const zoneRaw = jsonString(o.zone, 'zone');
  const zone = zoneRaw == null ? null : clean(zoneRaw) || null;
  if (zone != null && zone.length > 40) throw bad('구역은 40자 이하로 적어 주세요.');
  const count = jsonInt(o.count, 'count');
  if (count != null && (count < 1 || count > 10)) throw bad('매수는 1~10장이어야 합니다.');
  return { state: 'GOT', zone, count };
}

const planBody = (p: gathering_seat_plans | null) => ({
  viewMode: p?.view_mode ?? 'SEATED',
  items: parseItems(p?.items_json ?? null),
  alerts: alertsOf(p),
  checklist: readPlanJson(p?.items_json ?? null).checklist,
  result: readPlanJson(p?.items_json ?? null).result,
  round: readPlanJson(p?.items_json ?? null).round,
  price: readPlanJson(p?.items_json ?? null).price,
  togetherCount: p?.together_count ?? 1,
  shared: p?.shared === true,
  booked: p?.booked === true,
  updatedAt: p ? localDateTime(p.updated_at) : null,
});

/** 공연·전시 모임의 예매 정보·좌석 우선순위 메모·오픈 알림. 예매처 접속·자동 선택은 하지 않는다. */
@Injectable()
export class GatheringTicketService {
  private readonly log = new Logger('GatheringTicketService');
  constructor(private readonly prisma: PrismaService, private readonly notifications: GatheringNotificationService, private readonly limits: SharedLimitService) {}

  /** 모임 응답에 붙일 예매 단계(모임 여러 개를 한 번에) */
  async phasesByGathering(ids: bigint[]) {
    const map = new Map<bigint, { id: number; name: string; opensAt: string | null }[]>();
    if (!ids.length) return map;
    const rows = await this.prisma.gathering_ticket_phases.findMany({ where: { gathering_id: { in: ids } }, orderBy: [{ sort_order: 'asc' }, { id: 'asc' }] });
    for (const r of rows) {
      const list = map.get(r.gathering_id) ?? [];
      list.push({ id: Number(r.id), name: r.name, opensAt: localDateTime(r.opens_at) });
      map.set(r.gathering_id, list);
    }
    return map;
  }

  /** 오픈 시각은 모임 시작 전이어야 한다 */
  checkPhases(phases: TicketPhaseInput[], start: Date) {
    for (const p of phases) if (!(p.opensAt < start)) throw bad('예매 오픈 시각은 모임 시작 시간 이전이어야 합니다.');
  }

  async replacePhases(gatheringId: bigint, phases: TicketPhaseInput[]) {
    await this.prisma.gathering_ticket_phases.deleteMany({ where: { gathering_id: gatheringId } });
    const sorted = [...phases].sort((a, b) => a.opensAt.getTime() - b.opensAt.getTime());
    const created = now();
    if (sorted.length) await this.prisma.gathering_ticket_phases.createMany({ data: sorted.map((p, i) => ({ gathering_id: gatheringId, name: p.name, opens_at: p.opensAt, sort_order: i, created_at: created })) });
  }

  async deleteForGathering(gatheringId: bigint) {
    await this.prisma.gathering_ticket_phases.deleteMany({ where: { gathering_id: gatheringId } });
    await this.prisma.gathering_seat_plans.deleteMany({ where: { gathering_id: gatheringId } });
  }

  private async load(id: number) {
    const g = await this.prisma.gatherings.findUnique({ where: { id: BigInt(id) } });
    if (!g) throw AppError.status(404, '모임을 찾을 수 없습니다.');
    if (g.category !== PERFORMANCE) throw AppError.status(404, '공연·전시 모임이 아닙니다.');
    return g;
  }

  /** 참여·대기자 또는 만든 사람인지 */
  private async canPlan(g: gatherings, memberId: number) {
    if (g.created_by === BigInt(memberId)) return true;
    const p = await this.prisma.gathering_participants.findFirst({ where: { gathering_id: g.id, member_id: BigInt(memberId), status: { in: ['PARTICIPATING', 'WAITING'] } }, select: { id: true } });
    return p != null;
  }

  /** GET /api/gatherings/{id}/ticket — 공개, 로그인이면 내 메모 포함. 다른 사람 메모 원문·이름은 내보내지 않는다. */
  async summary(id: number, memberId?: number) {
    const g = await this.load(id);
    const [phases, plans, parts] = await Promise.all([
      this.prisma.gathering_ticket_phases.findMany({ where: { gathering_id: g.id }, orderBy: [{ sort_order: 'asc' }, { id: 'asc' }] }),
      this.prisma.gathering_seat_plans.findMany({ where: { gathering_id: g.id } }),
      this.prisma.gathering_participants.findMany({ where: { gathering_id: g.id, status: { in: ['PARTICIPATING', 'WAITING'] } }, select: { member_id: true, status: true } }),
    ]);
    const participants = new Set(parts.filter((p) => p.status === 'PARTICIPATING').map((p) => p.member_id));
    const members = new Set([...parts.map((p) => p.member_id), g.created_by]);
    const participantCount = participants.size;
    const t = wallClockNow();
    const next = phases.find((p) => p.opens_at > t);
    const demand = new Map<string, number>();
    for (const p of plans) {
      if (p.shared !== true) continue;
      const first = parseItems(p.items_json)[0];
      if (!first) continue;
      const key = first.zone;
      demand.set(key, (demand.get(key) ?? 0) + 1);
    }
    // 예매 결과 — 수는 모두, 이름·구역은 공유를 켠 사람만(PLANNING_ticket-assist-v2.md P0-4)
    const resultCounts = { got: 0, failed: 0, waiting: 0 };
    const sharedResults: { memberId: bigint; result: SeatResult }[] = [];
    for (const p of plans) {
      if (!members.has(p.member_id)) continue;
      const r = readPlanJson(p.items_json).result;
      if (!r) continue;
      if (r.state === 'GOT') resultCounts.got++; else if (r.state === 'FAILED') resultCounts.failed++; else resultCounts.waiting++;
      if (p.shared === true) sharedResults.push({ memberId: p.member_id, result: r });
    }
    const names = sharedResults.length
      ? new Map((await this.prisma.members.findMany({ where: { id: { in: sharedResults.map((x) => x.memberId) } }, select: { id: true, name: true } })).map((m) => [m.id, m.name]))
      : new Map<bigint, string>();
    const order: Record<ResultState, number> = { GOT: 0, WAITING: 1, FAILED: 2 };
    const results = sharedResults
      .map((x) => ({ name: names.get(x.memberId) ?? '참여자', mine: memberId != null && x.memberId === BigInt(memberId), ...x.result }))
      .sort((a, b) => order[a.state] - order[b.state] || (a.zone ?? '').localeCompare(b.zone ?? '') || a.name.localeCompare(b.name));
    const mine = memberId != null && (await this.canPlan(g, memberId)) ? plans.find((p) => p.member_id === BigInt(memberId)) ?? null : undefined;
    return {
      gatheringId: Number(g.id),
      serverNow: localDateTime(t),
      vendor: g.ticket_vendor,
      url: g.ticket_url,
      phases: phases.map((p) => ({ id: Number(p.id), name: p.name, opensAt: localDateTime(p.opens_at), passed: p.opens_at <= t })),
      nextPhaseId: next ? Number(next.id) : null,
      bookedCount: plans.filter((p) => p.booked === true && participants.has(p.member_id)).length,
      participantCount,
      zoneDemand: [...demand.entries()].map(([zone, count]) => ({ zone, count })).sort((a, b) => b.count - a.count || a.zone.localeCompare(b.zone)),
      resultCounts,
      results,
      // 예매 매니저(C안) — 좌석 1순위를 적은 사람 수, 모임 사람 수(참여·대기·만든 사람), 만든 사람만 다시 묻기
      memberCount: members.size,
      plannedCount: plans.filter((p) => members.has(p.member_id) && parseItems(p.items_json).length > 0).length,
      canNudge: memberId != null && g.created_by === BigInt(memberId),
      canPlan: mine !== undefined,
      myPlan: mine === undefined ? null : planBody(mine),
    };
  }

  /**
   * POST /api/gatherings/{id}/ticket/nudge — 만든 사람만. PLAN = 좌석 1순위를 안 적은 사람, RESULT = 예매 결과를 안 적은 사람에게
   * 인앱 알림. 같은 모임·종류는 6시간에 한 번(SharedLimitService).
   */
  async nudge(id: number, memberId: number, kind: string) {
    const g = await this.load(id);
    if (g.created_by !== BigInt(memberId)) throw AppError.status(403, '모임을 만든 사람만 다시 물어볼 수 있습니다.');
    if (kind !== 'PLAN' && kind !== 'RESULT') throw bad('kind는 PLAN 또는 RESULT여야 합니다.');
    const [plans, parts] = await Promise.all([
      this.prisma.gathering_seat_plans.findMany({ where: { gathering_id: g.id }, select: { member_id: true, items_json: true } }),
      this.prisma.gathering_participants.findMany({ where: { gathering_id: g.id, status: { in: ['PARTICIPATING', 'WAITING'] } }, select: { member_id: true } }),
    ]);
    const byMember = new Map(plans.map((p) => [p.member_id, readPlanJson(p.items_json)]));
    const targets = [...new Set(parts.map((p) => p.member_id))].filter((m) => m !== g.created_by).filter((m) => {
      const p = byMember.get(m);
      return kind === 'PLAN' ? !p || p.items.length === 0 : !p || p.result == null;
    });
    if (!targets.length) return { sent: 0 };
    if (!(await this.limits.allow(`ticket-nudge:${g.id}:${kind}`, 1, 6 * 3600))) {
      throw AppError.status(429, '조금 전에 이미 물어봤어요. 6시간 뒤에 다시 물어볼 수 있어요.');
    }
    const type = kind === 'PLAN' ? 'TICKET_PLAN_NUDGE' : 'TICKET_RESULT_NUDGE';
    const message = (kind === 'PLAN'
      ? `'${g.title}' 좌석 1순위를 적어 주세요. 모임원과 노리는 구역을 맞출 수 있어요.`
      : `'${g.title}' 예매 결과를 알려 주세요. 됐어요·취소표 대기·실패 중에서 골라요.`).slice(0, 300);
    for (const m of targets) await this.notifications.notifySafe(m, g.id, type, message);
    this.log.log(`[TICKET] 다시 묻기 ${kind} gathering=${g.id} ${targets.length}명`);
    return { sent: targets.length };
  }

  /** GET /api/gatherings/{id}/ticket/vendor-time — 공개. 예매 링크 호스트가 허용 목록일 때만 HEAD 1번(30초 캐시) */
  async vendorTime(id: number) {
    const g = await this.load(id);
    return readVendorTime(g.ticket_url);
  }

  /** PUT /api/gatherings/{id}/seat-plan — 보낸 필드만 바꾼다. 참여·대기자와 만든 사람만. */
  async savePlan(id: number, memberId: number, b: Record<string, unknown>) {
    const g = await this.load(id);
    if (!(await this.canPlan(g, memberId))) throw AppError.status(403, '모임 참여자만 좌석 우선순위를 적을 수 있습니다.');
    const before = await this.prisma.gathering_seat_plans.findUnique({ where: { gathering_id_member_id: { gathering_id: g.id, member_id: BigInt(memberId) } } });
    const prev = readPlanJson(before?.items_json ?? null);
    const next: PlanJson = { ...prev };
    let jsonChanged = false;
    const data: { view_mode?: string; items_json?: string; together_count?: number; shared?: boolean; booked?: boolean } = {};
    const mode = jsonString(b.viewMode, 'viewMode');
    if (mode != null) {
      const m = mode.trim().toUpperCase();
      if (m !== 'SEATED' && m !== 'STANDING') throw bad('관람 방식은 지정석 또는 스탠딩만 고를 수 있습니다.');
      data.view_mode = m;
    }
    if (b.items !== undefined && b.items !== null) {
      if (!Array.isArray(b.items)) throw new Error('Cannot deserialize items');
      const items: SeatItem[] = [];
      for (const x of b.items) {
        const o = (x ?? {}) as Record<string, unknown>;
        const zone = clean(jsonString(o.zone, 'zone') ?? '');
        if (!zone) continue; // 빈 줄은 버린다
        if (zone.length > 40) throw bad('구역은 40자 이하로 적어 주세요.');
        const noteRaw = jsonString(o.note, 'note');
        const note = noteRaw == null ? null : clean(noteRaw) || null;
        if (note != null && note.length > 60) throw bad('메모는 60자 이하로 적어 주세요.');
        items.push({ zone, note });
      }
      if (items.length > MAX_SEAT_ITEMS) throw bad(`우선순위는 ${MAX_SEAT_ITEMS}개까지 적을 수 있습니다.`);
      next.items = items;
      jsonChanged = true;
    }
    if (b.alerts !== undefined && b.alerts !== null) {
      if (!Array.isArray(b.alerts) || b.alerts.some((x) => typeof x !== 'string' || !(ALERT_KINDS as readonly string[]).includes(x))) {
        throw bad('알림 시점은 DAY(하루 전)·HOUR(1시간 전)·SOON(10분 전) 중에서 고를 수 있습니다.');
      }
      next.alerts = ALERT_KINDS.filter((k) => (b.alerts as string[]).includes(k));
      jsonChanged = true;
    }
    if (b.checklist !== undefined && b.checklist !== null) {
      if (!Array.isArray(b.checklist) || b.checklist.some((x) => typeof x !== 'string' || !(CHECKLIST_KEYS as readonly string[]).includes(x))) {
        throw bad('준비 항목을 다시 골라 주세요.');
      }
      next.checklist = CHECKLIST_KEYS.filter((k) => (b.checklist as string[]).includes(k));
      jsonChanged = true;
    }
    // 회차·가격대 메모(P1) — null·빈 값 = 지우기
    for (const [key, label] of [['round', '회차'], ['price', '가격대']] as const) {
      if (b[key] === undefined) continue;
      const raw = b[key] === null ? null : jsonString(b[key], key);
      const v = raw == null ? null : clean(raw) || null;
      if (v != null && v.length > 40) throw bad(`${label} 메모는 40자 이하로 적어 주세요.`);
      next[key] = v;
      jsonChanged = true;
    }
    let resultBooked: boolean | null = null;
    if (b.result !== undefined) {
      next.result = readResult(b.result);
      resultBooked = next.result?.state === 'GOT';
      jsonChanged = true;
    }
    if (jsonChanged) data.items_json = writePlanJson(next);
    const together = jsonInt(b.togetherCount, 'togetherCount');
    if (together != null) {
      if (together < 1 || together > 10) throw bad('같이 앉을 인원은 1~10명이어야 합니다.');
      data.together_count = together;
    }
    const shared = jsonBool(b.shared, 'shared');
    if (shared != null) data.shared = shared;
    const booked = jsonBool(b.booked, 'booked');
    if (booked != null) data.booked = booked;
    // 결과를 적으면 "예매했어요"도 같이 맞춘다(됐어요 = 예매함)
    if (resultBooked != null) data.booked = resultBooked;
    const updated_at = now();
    const saved = await this.prisma.gathering_seat_plans.upsert({
      where: { gathering_id_member_id: { gathering_id: g.id, member_id: BigInt(memberId) } },
      create: { gathering_id: g.id, member_id: BigInt(memberId), view_mode: data.view_mode ?? 'SEATED', items_json: data.items_json ?? '[]', together_count: data.together_count ?? 1, shared: data.shared ?? false, booked: data.booked ?? false, updated_at },
      update: { ...data, updated_at },
    });
    return planBody(saved);
  }

  /**
   * 5분 배치(GatheringReminderService) — 단계별 오픈 하루 전(24h~1h)·1시간 전(1h~10m)·곧(10m 안).
   * 같은 단계·같은 종류·같은 회원은 한 번만(related_post_id = 단계 id).
   */
  async sendOpenReminders(): Promise<number> {
    const t = wallClockNow();
    const phases = await this.prisma.gathering_ticket_phases.findMany({ where: { opens_at: { gt: t, lte: new Date(t.getTime() + 24 * HOUR) } }, orderBy: { opens_at: 'asc' } });
    if (!phases.length) return 0;
    const gs = await this.prisma.gatherings.findMany({ where: { id: { in: [...new Set(phases.map((p) => p.gathering_id))] }, category: PERFORMANCE, status: { not: 'ENDED' } } });
    const gById = new Map(gs.map((g) => [g.id, g]));
    const parts = await this.prisma.gathering_participants.findMany({ where: { gathering_id: { in: gs.map((g) => g.id) }, status: { in: ['PARTICIPATING', 'WAITING'] } }, orderBy: { id: 'asc' }, select: { gathering_id: true, member_id: true } });
    const sentRows = await this.prisma.gathering_notifications.findMany({ where: { related_post_id: { in: phases.map((p) => p.id) }, type: { in: ['TICKET_OPEN_DAY', 'TICKET_OPEN_HOUR', 'TICKET_OPEN_SOON'] } }, select: { related_post_id: true, member_id: true, type: true } });
    const sent = new Set(sentRows.map((r) => `${r.type}:${r.related_post_id}:${r.member_id}`));
    // 회원이 고른 알림 시점(메모가 없거나 설정한 적 없으면 모두 켬)
    const plans = await this.prisma.gathering_seat_plans.findMany({ where: { gathering_id: { in: gs.map((g) => g.id) } }, select: { gathering_id: true, member_id: true, items_json: true } });
    const wants = new Map(plans.map((p) => [`${p.gathering_id}:${p.member_id}`, new Set(alertsOf(p).map((k) => ALERT_TYPE[k]))]));
    let n = 0;
    for (const p of phases) {
      const g = gById.get(p.gathering_id);
      if (!g) continue;
      const left = p.opens_at.getTime() - t.getTime();
      const type = left <= 10 * MINUTE ? 'TICKET_OPEN_SOON' : left <= HOUR ? 'TICKET_OPEN_HOUR' : 'TICKET_OPEN_DAY';
      const hh = `${String(p.opens_at.getUTCHours()).padStart(2, '0')}:${String(p.opens_at.getUTCMinutes()).padStart(2, '0')}`;
      const when = type === 'TICKET_OPEN_SOON' ? `곧(${hh})` : type === 'TICKET_OPEN_HOUR' ? `1시간 안에(${hh})` : `${p.opens_at.getUTCMonth() + 1}월 ${p.opens_at.getUTCDate()}일 ${hh}에`;
      const vendor = g.ticket_vendor ? ` · ${g.ticket_vendor}` : '';
      const message = `'${g.title}' ${p.name} 예매가 ${when} 열려요${vendor}. 예매처에서 직접 골라 주세요.`.slice(0, 300);
      const targets = new Set<bigint>([g.created_by, ...parts.filter((x) => x.gathering_id === g.id).map((x) => x.member_id)]);
      for (const m of targets) {
        if (sent.has(`${type}:${p.id}:${m}`)) continue;
        const want = wants.get(`${g.id}:${m}`);
        if (want && !want.has(type)) continue;
        await this.notifications.notifySafe(m, g.id, type, message, p.id);
        n++;
      }
    }
    if (n) this.log.log(`[TICKET] 예매 오픈 알림 ${n}건`);
    return n;
  }
}
