import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { IcsEvent } from '../common/ics.js';
import { localDateTime, wallClockNow } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';

const HOUR = 3600000;
const MAX_EVENTS = 500;
const ACTIVE_GATHERING = ['RECRUITING', 'RECRUITMENT_CLOSED', 'SCHEDULED', 'ONGOING'];
/** 예약 유형 → 한글 이름·예상 소요 시간(웹 ShootTypeSelector와 같은 값) */
const BOOKING_TYPES: Record<string, { label: string; hours: number }> = {
  WEDDING: { label: '웨딩', hours: 8 }, SNAP: { label: '스냅', hours: 2 }, PROFILE: { label: '프로필', hours: 1 },
  MATERNITY: { label: '만삭', hours: 2 }, NEWBORN: { label: '신생아', hours: 3 }, COMMERCIAL: { label: '상업', hours: 4 },
  CUSTOM: { label: '협의', hours: 2 },
};

export type EventType = 'gathering' | 'booking' | 'meet' | 'ticket';
export interface ScheduleEvent {
  id: string;
  type: EventType;
  targetId: number;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location: string | null;
  description: string | null;
  status: string;
  role: 'HOST' | 'PARTICIPANT' | 'PHOTOGRAPHER' | 'REQUESTER' | 'RECEIVER' | null;
  path: string;
}

/** DATE 컬럼(UTC 자정) + "HH:mm" → 벽시계 Date. 시간이 없거나 형식이 틀리면 null */
function withTime(day: Date, time: string | null | undefined) {
  const m = time ? /^(\d{1,2}):(\d{2})/.exec(time.trim()) : null;
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), Number(m[1]), Number(m[2])));
}

function frontendBase() {
  return (process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? 'https://happiness.io.kr' : 'http://localhost:3000')).replace(/\/+$/, '');
}

/**
 * 일정 관리 — 내 예약·약속·출사를 하나로(PLANNING_schedule-calendar-sync.md). 새 API에만 있다.
 * 시각은 모두 한국 시간 벽시계 값(저장된 그대로).
 */
@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  /** from = "YYYY-MM-DD"(없으면 오늘 − 30일, 한국 시간) */
  parseFrom(raw: string | undefined) {
    if (raw == null || raw === '') {
      const t = wallClockNow();
      return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - 30));
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    const d = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
    if (!d || Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(m![3])) throw AppError.status(400, 'from은 YYYY-MM-DD 형식이어야 합니다.');
    return d;
  }

  private bookingEvent(b: { id: bigint; client_name: string; shoot_date: Date; shoot_time: string | null; shoot_type: string | null; status: string | null }): ScheduleEvent {
    const type = b.shoot_type ? BOOKING_TYPES[b.shoot_type] : undefined;
    const start = withTime(b.shoot_date, b.shoot_time);
    return {
      id: `booking-${b.id}`, type: 'booking', targetId: Number(b.id),
      title: `${b.client_name} 촬영${type ? ` (${type.label})` : ''}`,
      start: start ?? b.shoot_date, end: start ? new Date(start.getTime() + (type?.hours ?? 2) * HOUR) : b.shoot_date, allDay: !start,
      location: null, description: type ? `촬영 유형: ${type.label}` : null, status: b.status ?? 'CONFIRMED', role: 'PHOTOGRAPHER', path: '/bookings',
    };
  }

  private meetEvent(m: { id: bigint; requester_id: bigint; receiver_id: bigint; confirmed_date: Date | null; confirmed_time: string | null; location_name: string | null; location_address: string | null; status: string },
    me: bigint, names: Map<string, string>): ScheduleEvent {
    const isRequester = m.requester_id === me;
    const other = names.get((isRequester ? m.receiver_id : m.requester_id).toString());
    const day = m.confirmed_date!;
    const start = withTime(day, m.confirmed_time);
    const location = [m.location_name, m.location_address].filter(Boolean).join(' · ') || null;
    return {
      id: `meet-${m.id}`, type: 'meet', targetId: Number(m.id), title: other ? `${other}님과 촬영 약속` : '촬영 약속',
      start: start ?? day, end: start ? new Date(start.getTime() + HOUR) : day, allDay: !start,
      location, description: null, status: m.status, role: isRequester ? 'REQUESTER' : 'RECEIVER', path: `/meets/${m.id}`,
    };
  }

  private gatheringEvent(g: { id: bigint; title: string; start_date_time: Date; end_date_time: Date; location: string; preparation_note: string | null; status: string; created_by: bigint },
    me: bigint | null): ScheduleEvent {
    return {
      id: `gathering-${g.id}`, type: 'gathering', targetId: Number(g.id), title: `📷 ${g.title}`,
      start: g.start_date_time, end: g.end_date_time, allDay: false, location: g.location,
      description: g.preparation_note ? `준비물: ${g.preparation_note}` : null, status: g.status,
      role: me == null ? null : g.created_by === me ? 'HOST' : 'PARTICIPANT', path: `/gatherings/${g.id}`,
    };
  }

  /** 예매 오픈 — 30분짜리 일정, 알림은 10분 전(toIcs) */
  private ticketEvent(p: { id: bigint; name: string; opens_at: Date }, g: { id: bigint; title: string; ticket_vendor: string | null; ticket_url: string | null; status: string }): ScheduleEvent {
    const description = [g.ticket_vendor ? `예매처: ${g.ticket_vendor}` : null, g.ticket_url, '예매는 예매처에서 직접 해 주세요.'].filter(Boolean).join('\n');
    return {
      id: `ticket-${p.id}`, type: 'ticket', targetId: Number(p.id), title: `🎫 ${g.title} ${p.name} 예매 오픈`,
      start: p.opens_at, end: new Date(p.opens_at.getTime() + HOUR / 2), allDay: false, location: g.ticket_vendor,
      description, status: g.status, role: null, path: `/gatherings/${g.id}`,
    };
  }

  async myEvents(memberId: number, from: Date): Promise<ScheduleEvent[]> {
    const me = BigInt(memberId);
    const [bookings, meets, joined] = await Promise.all([
      this.prisma.bookings.findMany({ where: { member_id: me, status: 'CONFIRMED', shoot_date: { gte: from } } }),
      this.prisma.meets.findMany({ where: { status: 'CONFIRMED', confirmed_date: { gte: from }, OR: [{ requester_id: me }, { receiver_id: me }] } }),
      this.prisma.gathering_participants.findMany({ where: { member_id: me, status: 'PARTICIPATING' }, select: { gathering_id: true } }),
    ]);
    const gatherings = await this.prisma.gatherings.findMany({
      where: { status: { in: ACTIVE_GATHERING }, end_date_time: { gte: from }, OR: [{ created_by: me }, { id: { in: joined.map((j) => j.gathering_id) } }] },
    });
    const otherIds = [...new Set(meets.map((m) => (m.requester_id === me ? m.receiver_id : m.requester_id)))];
    const names = new Map((otherIds.length ? await this.prisma.members.findMany({ where: { id: { in: otherIds } }, select: { id: true, name: true } }) : [])
      .map((m) => [m.id.toString(), m.name]));
    const events = [
      ...bookings.map((b) => this.bookingEvent(b)),
      ...meets.map((m) => this.meetEvent(m, me, names)),
      ...gatherings.map((g) => this.gatheringEvent(g, me)),
    ];
    events.sort((a, b) => a.start.getTime() - b.start.getTime() || a.id.localeCompare(b.id));
    return events.slice(0, MAX_EVENTS);
  }

  /** 일정 하나 — 출사는 공개, 예약은 작가 본인, 약속은 당사자만(아니면 404) */
  async oneEvent(type: string, id: number, memberId: number | null): Promise<ScheduleEvent> {
    const notFound = () => AppError.status(404, '일정을 찾을 수 없습니다.');
    const me = memberId == null ? null : BigInt(memberId);
    if (type === 'gathering') {
      const g = await this.prisma.gatherings.findUnique({ where: { id: BigInt(id) } });
      if (!g) throw notFound();
      return this.gatheringEvent(g, me);
    }
    if (type === 'ticket') {
      // 공연·전시 모임의 예매 오픈 단계 하나(id = 단계 id) — 모임 상세처럼 공개
      const p = await this.prisma.gathering_ticket_phases.findUnique({ where: { id: BigInt(id) } });
      const g = p ? await this.prisma.gatherings.findUnique({ where: { id: p.gathering_id } }) : null;
      if (!p || !g || g.category !== 'PERFORMANCE') throw notFound();
      return this.ticketEvent(p, g);
    }
    if (me == null) throw AppError.status(401, '로그인이 필요합니다.');
    if (type === 'booking') {
      const b = await this.prisma.bookings.findFirst({ where: { id: BigInt(id), member_id: me } });
      if (!b) throw notFound();
      return this.bookingEvent(b);
    }
    if (type === 'meet') {
      const m = await this.prisma.meets.findFirst({ where: { id: BigInt(id), OR: [{ requester_id: me }, { receiver_id: me }] } });
      if (!m || !m.confirmed_date) throw notFound();
      const otherId = m.requester_id === me ? m.receiver_id : m.requester_id;
      const other = await this.prisma.members.findUnique({ where: { id: otherId }, select: { name: true } });
      return this.meetEvent(m, me, new Map(other ? [[otherId.toString(), other.name]] : []));
    }
    throw notFound();
  }

  toJson(e: ScheduleEvent) {
    return { ...e, start: localDateTime(e.start), end: localDateTime(e.end) };
  }

  toIcs(e: ScheduleEvent): IcsEvent {
    return {
      uid: `${e.id}@happiness.io.kr`, title: e.title, start: e.start, end: e.end, allDay: e.allDay,
      location: e.location, description: e.description, url: `${frontendBase()}${e.path}`, alarmMinutes: e.allDay ? null : e.type === 'ticket' ? 10 : 60,
    };
  }
}
