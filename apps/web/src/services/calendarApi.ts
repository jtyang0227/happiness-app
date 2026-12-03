import apiClient from '../api/apiClient';

/** 일정 관리 + 캘린더에 추가(.ics) — 새 API에만 있는 경로(PLANNING_schedule-calendar-sync.md) */
export interface ScheduleEvent {
  id: string;
  type: 'gathering' | 'booking' | 'meet' | 'ticket';
  targetId: number;
  title: string;
  start: string; // 한국 시간 벽시계 "2027-03-01T05:30:00"
  end: string;
  allDay: boolean;
  location?: string | null;
  description?: string | null;
  status?: string;
  role?: 'HOST' | 'PARTICIPANT' | 'PHOTOGRAPHER' | 'REQUESTER' | 'RECEIVER' | null;
  path: string;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const calendarApi = {
  my: (from?: string): Promise<ScheduleEvent[]> =>
    apiClient.get('/calendar/my', { params: from ? { from } : {} }).then(r => r.data),

  /** 내 일정 전체 .ics 받기 */
  downloadMy: () =>
    apiClient.get('/calendar/my.ics', { responseType: 'blob' }).then(r => saveBlob(r.data, 'happiness-schedule.ics')),

  /** 구독 주소(자동 동기화) — 상태 / 만들기·다시 만들기(이전 주소 끊김, 주소는 이 응답에서만) / 끊기 */
  feedStatus: (): Promise<{ active: boolean; createdAt: string | null; lastUsedAt: string | null }> =>
    apiClient.get('/calendar/feed').then(r => r.data),
  issueFeed: (): Promise<{ url: string; webcalUrl: string; createdAt: string }> =>
    apiClient.post('/calendar/feed').then(r => r.data),
  revokeFeed: () => apiClient.delete('/calendar/feed'),

  /** 일정 하나 .ics 받기 — 출사는 비로그인도 가능 */
  downloadOne: (type: ScheduleEvent['type'], targetId: number) =>
    apiClient.get(`/calendar/event/${type}/${targetId}.ics`, { responseType: 'blob' })
      .then(r => saveBlob(r.data, `happiness-${type}-${targetId}.ics`)),
};

/** 구글 캘린더 "일정 추가" 링크 — 서버 없이 URL만으로(시간은 한국 시간 그대로 ctz) */
export function googleCalendarUrl(e: Pick<ScheduleEvent, 'title' | 'start' | 'end' | 'allDay' | 'location' | 'description' | 'path'>) {
  const compact = (s: string) => s.slice(0, 19).replace(/[-:]/g, '');
  let dates: string;
  if (e.allDay) {
    const d = e.start.slice(0, 10);
    const next = new Date(`${d}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    dates = `${d.replace(/-/g, '')}/${next.toISOString().slice(0, 10).replace(/-/g, '')}`;
  } else {
    dates = `${compact(e.start)}/${compact(e.end)}`;
  }
  const details = [e.description, typeof window !== 'undefined' ? `${window.location.origin}${e.path}` : null].filter(Boolean).join('\n\n');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates, ctz: 'Asia/Seoul' });
  if (e.location) q.set('location', e.location);
  if (details) q.set('details', details);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

export default calendarApi;
