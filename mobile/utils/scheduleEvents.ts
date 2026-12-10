import { bookingApi } from '../src/api/bookingApi';
import { meetApi, gatheringApi } from '../services/api';
import { COLORS } from '../constants/colors';

/**
 * 통합 일정 병합 — 웹 utils/scheduleEvents.ts·/calendar와 같은 규칙.
 * 예약 CONFIRMED · 약속 CONFIRMED · 모임 SCHEDULED/ONGOING 을 Promise.allSettled 로 모은다(하나 실패해도 나머지는 보임).
 * 통합 일정 화면(ScheduleScreen)과 업무 탭(WorkspaceScreen)이 같이 쓴다.
 */
export const TYPE_META = {
  booking:   { label: '예약', color: COLORS.primary },
  meet:      { label: '약속', color: COLORS.success },
  gathering: { label: '모임', color: '#B45309' },
};

export type ScheduleEvent = {
  id: string;
  type: keyof typeof TYPE_META;
  dateKey: string;
  time: string;
  title: string;
  subtitle: string | null;
  target: { screen: string; params?: Record<string, unknown> };
};

const SHOOT_LABELS = {
  PROFILE: '프로필', WEDDING: '웨딩', COMMERCIAL: '상업', EVENT: '행사',
  FAMILY: '가족', PRODUCT: '제품', OTHER: '기타',
};

const pad = (n) => String(n).padStart(2, '0');
export const localKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateKeyOf = (v) => (typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : null);
const shortTime = (t) => (t ? String(t).slice(0, 5) : '');

export function formatDayLabel(key: string, todayKey: string, tomorrowKey?: string) {
  if (key === todayKey) return '오늘';
  if (tomorrowKey && key === tomorrowKey) return '내일';
  const d = new Date(`${key}T00:00:00`);
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${days[d.getDay()]})`;
}

export async function loadScheduleEvents(userId?: number): Promise<{ events: ScheduleEvent[]; failed: string[] }> {
  const [bookingRes, meetRes, gatheringRes] = await Promise.allSettled([
    bookingApi.getMyBookings('CONFIRMED'),
    meetApi.list(),
    gatheringApi.getMy(),
  ]);
  const failed: string[] = [];
  const merged: ScheduleEvent[] = [];

  if (bookingRes.status === 'fulfilled') {
    const list: any[] = Array.isArray(bookingRes.value) ? bookingRes.value : [];
    list.forEach(b => {
      const key = dateKeyOf(b.shootDate);
      if (!key) return;
      merged.push({
        id: `booking-${b.id}`, type: 'booking', dateKey: key,
        time: shortTime(b.shootTime),
        title: b.clientName ? `${b.clientName} 촬영` : '촬영 예약',
        subtitle: SHOOT_LABELS[b.shootType] || null,
        target: { screen: 'Booking' },
      });
    });
  } else failed.push('예약');

  if (meetRes.status === 'fulfilled') {
    const raw: any = meetRes.value;
    const list: any[] = Array.isArray(raw) ? raw : raw?.data || [];
    list.forEach(m => {
      if (m.status !== 'CONFIRMED') return;
      const key = dateKeyOf(m.confirmedDate);
      if (!key) return;
      const other = m.requesterId === userId ? m.receiverName : m.requesterName;
      merged.push({
        id: `meet-${m.id}`, type: 'meet', dateKey: key,
        time: shortTime(m.confirmedTime),
        title: other ? `${other}님과 약속` : '약속',
        subtitle: m.locationName || null,
        target: { screen: 'MeetDetail', params: { meetId: m.id } },
      });
    });
  } else failed.push('약속');

  if (gatheringRes.status === 'fulfilled') {
    const raw: any = gatheringRes.value;
    const list: any[] = Array.isArray(raw) ? raw : [];
    list.forEach(g => {
      if (g.status !== 'SCHEDULED' && g.status !== 'ONGOING') return;
      const key = dateKeyOf(g.startDateTime);
      if (!key) return;
      merged.push({
        id: `gathering-${g.id}`, type: 'gathering', dateKey: key,
        time: shortTime(String(g.startDateTime).slice(11)),
        title: g.title,
        subtitle: g.participantCount != null ? `참여자 ${g.participantCount}명` : null,
        target: { screen: 'GatheringDetail', params: { gatheringId: g.id } },
      });
    });
  } else failed.push('모임');

  merged.sort((a, b) => (a.dateKey + a.time).localeCompare(b.dateKey + b.time));
  return { events: merged, failed };
}
