/**
 * 메인 "지금 할 일" 고르기 (DESIGN_PROMPT_home-now-wall.md, 시안 A).
 * 여러 할 일 중 가장 급한 하나를 큰 카드로, 나머지는 작은 칩으로 보여 준다.
 */
import { dDayLabel, daysUntil } from './outingRoll';

export type HomeOuting = { id: number; title: string; status: string; startDateTime: string; location?: string | null };

export type HomeNowInput = {
  next: HomeOuting | null;
  todayKey: string;
  unreadInquiries: number;
  bookingRequests: number;
  recruiting: number;
  firstStepsVisible: boolean;
};

export type HomeCard = { kind: 'outing' | 'inquiry' | 'booking' | 'recruiting' | 'create'; eyebrow: string; title: string; sub: string; to: string };
export type HomeChip = { key: string; label: string; to: string };

function hhmm(v: string) { return typeof v === 'string' ? v.slice(11, 16) : ''; }
function mmdd(v: string) { return typeof v === 'string' && v.length >= 10 ? `${v.slice(5, 7)}.${v.slice(8, 10)}` : ''; }

function outingCard(g: HomeOuting, todayKey: string): HomeCard {
  const days = daysUntil(g.startDateTime, todayKey);
  const eyebrow = g.status === 'ONGOING' ? '지금 출사 중'
    : days <= 0 ? '오늘 출사' : days === 1 ? '내일 출사' : `이번 출사 · ${dDayLabel(days)}`;
  const when = [mmdd(g.startDateTime), hhmm(g.startDateTime)].filter(Boolean).join(' ');
  const sub = [when, g.location].filter(Boolean).join(' · ');
  return { kind: 'outing', eyebrow, title: g.title, sub: sub || '출사 자세히 보기', to: `/gatherings/${g.id}` };
}

export function pickHomeNow(i: HomeNowInput): { main: HomeCard | null; chips: HomeChip[] } {
  const soon = i.next && (i.next.status === 'ONGOING' || daysUntil(i.next.startDateTime, i.todayKey) <= 1);
  const inquiry: HomeCard | null = i.unreadInquiries > 0
    ? { kind: 'inquiry', eyebrow: '새 문의', title: `촬영 문의 ${i.unreadInquiries}건이 왔어요`, sub: '답장을 기다리고 있어요', to: '/inbox' } : null;
  const booking: HomeCard | null = i.bookingRequests > 0
    ? { kind: 'booking', eyebrow: '예약 요청', title: `예약 요청 ${i.bookingRequests}건`, sub: '확정하거나 거절해 주세요', to: '/bookings' } : null;
  const outing = i.next ? outingCard(i.next, i.todayKey) : null;

  let main: HomeCard | null = null;
  if (soon && outing) main = outing;
  else if (inquiry) main = inquiry;
  else if (booking) main = booking;
  else if (outing) main = outing;
  else if (i.firstStepsVisible) main = null; // 새 회원은 첫 3걸음 카드가 할 일을 대신한다
  else if (i.recruiting > 0) main = { kind: 'recruiting', eyebrow: '같이 찍으러 가요', title: `모집 중인 출사 ${i.recruiting}개`, sub: '마음에 드는 모임에 참여해 보세요', to: '/gatherings' };
  else main = { kind: 'create', eyebrow: '다음 출사', title: '출사 모임을 열어 볼까요?', sub: '장소와 날짜만 정하면 돼요', to: '/gatherings/new' };

  const chips: HomeChip[] = [];
  if (inquiry && main !== inquiry) chips.push({ key: 'inquiry', label: `새 문의 ${i.unreadInquiries}`, to: '/inbox' });
  if (booking && main !== booking) chips.push({ key: 'booking', label: `예약 요청 ${i.bookingRequests}`, to: '/bookings' });
  if (outing && main !== outing) chips.push({ key: 'outing', label: `${outing.eyebrow.replace('이번 출사 · ', '출사 ')}`, to: outing.to });
  return { main, chips };
}

/** "4:5" → "4 / 5" (CSS aspect-ratio). 모르면 null */
export function aspectOf(ratio: string | null | undefined): string | null {
  const m = /^(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)$/.exec(String(ratio || '').trim());
  if (!m) return null;
  const w = Number(m[1]); const h = Number(m[2]);
  return w > 0 && h > 0 ? `${w} / ${h}` : null;
}
