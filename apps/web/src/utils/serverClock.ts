/**
 * 서버 시각 보정 카운트다운(PLANNING_gathering-performance-ticket.md US2).
 * 모임 시각은 시간대 없는 한국 시간 벽시계("2026-12-05T20:00:00")라 +09:00으로 읽는다.
 * 응답의 serverNow와 받은 순간의 기기 시계 차이를 offset으로 두고, 이후 Date.now()+offset을 서버 시각으로 쓴다.
 */
const KST_OFFSET_MS = 9 * 3600000;

/** 한국 시간 벽시계 문자열 → epoch ms (못 읽으면 NaN) */
export function kstWallToEpoch(s: string | null | undefined): number {
  if (!s) return NaN;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) - KST_OFFSET_MS;
}

/** serverNow(벽시계)를 받은 순간의 기기 시계와의 차이(ms). 서버가 앞서면 양수 */
export function clockOffset(serverNow: string | null | undefined, receivedAt = Date.now()): number {
  const t = kstWallToEpoch(serverNow);
  return Number.isNaN(t) ? 0 : t - receivedAt;
}

/** 남은 시간 → "2일 03:04:05" / "03:04:05" (0 이하면 "00:00:00") */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const hms = [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
  return d > 0 ? `${d}일 ${hms}` : hms;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** 벽시계 문자열 → "12/5(금) 20:00" (기기 시간대와 무관) */
export function formatKstWall(s: string | null | undefined): string {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s) : null;
  if (!m) return '';
  const wd = WEEKDAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
  return `${+m[2]}/${+m[3]}(${wd}) ${m[4]}:${m[5]}`;
}
