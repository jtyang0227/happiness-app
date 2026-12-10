/* ── 30초 출사(빠른 모임) — 어디서·언제·몇 명·사진만 받고 나머지는 알아서 채운다 ──
 * 종료 = 시작 2시간 뒤, 모집 마감 = 시작 1시간 전(이미 지났으면 시작 시각), 제목 = "{장소} 출사". */
function pad2(n: number) { return String(n).padStart(2, '0'); }
function toLocalInput(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
/** 다가오는 요일(0=일 … 6=토) hour시. 오늘이 그 요일이고 아직 그 시각 전이면 오늘. */
export function nextWeekday(day: number, hour: number, now = new Date()) {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  let diff = (day - now.getDay() + 7) % 7;
  if (diff === 0 && d <= now) diff = 7;
  d.setDate(d.getDate() + diff);
  return toLocalInput(d);
}
export function quickDefaults(startInput: string, location: string, now = new Date()) {
  const start = new Date(startInput);
  const end = new Date(start.getTime() + 2 * 3600_000);
  const hourBefore = new Date(start.getTime() - 3600_000);
  const recruit = hourBefore > now ? hourBefore : start;
  return { endDateTime: toLocalInput(end), recruitmentEndDateTime: toLocalInput(recruit), title: `${location.trim()} 출사`.slice(0, 200) };
}
