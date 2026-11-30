/**
 * iCalendar(RFC 5545) 파일 만들기 — 일정 관리 "캘린더에 추가"(PLANNING_schedule-calendar-sync.md).
 * 모임·예약·약속 시각은 한국 시간 벽시계로 저장되므로(UTC 아님) TZID=Asia/Seoul로 그대로 쓴다.
 * 그래서 Date 값의 UTC 필드(getUTC*)를 "벽시계 숫자"로 읽는다(time.ts wallClockNow와 같은 규칙).
 */
export interface IcsEvent {
  uid: string;
  title: string;
  start: Date; // 벽시계 값(UTC 필드 = 한국 시간 숫자)
  end: Date;
  allDay: boolean;
  location?: string | null;
  description?: string | null;
  url?: string | null;
  /** 시간 있는 일정의 알림(분 전). 없으면 알림 없음 */
  alarmMinutes?: number | null;
}

const p2 = (n: number) => String(n).padStart(2, '0');
const date = (d: Date) => `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
const dateTime = (d: Date) => `${date(d)}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}`;

/** TEXT 값 이스케이프: \ ; , 줄바꿈 */
export function escapeText(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

/** 75바이트(UTF-8) 넘는 줄 접기 — 한글이 깨지지 않게 글자 단위로 자른다 */
export function fold(line: string) {
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch, 'utf8');
    const limit = out.length ? 74 : 75; // 이어지는 줄은 앞의 공백 1바이트 포함
    if (bytes + b > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const VTIMEZONE = [
  'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'X-LIC-LOCATION:Asia/Seoul',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'DTSTART:19700101T000000', 'END:STANDARD',
  'END:VTIMEZONE',
];

/** refreshHours: 구독 주소용 — 캘린더 앱에 몇 시간마다 다시 가져가라고 알림(REFRESH-INTERVAL·X-PUBLISHED-TTL) */
export function buildIcs(events: IcsEvent[], calendarName = 'Happiness 일정', stamp = new Date(), refreshHours?: number) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Happiness//Schedule//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendarName)}`, 'X-WR-TIMEZONE:Asia/Seoul',
    ...(refreshHours ? [`REFRESH-INTERVAL;VALUE=DURATION:PT${refreshHours}H`, `X-PUBLISHED-TTL:PT${refreshHours}H`] : []),
    ...VTIMEZONE,
  ];
  const dtstamp = `${dateTime(stamp)}Z`; // DTSTAMP는 실제 UTC 시각
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${dtstamp}`);
    if (e.allDay) {
      const endDay = new Date(Date.UTC(e.end.getUTCFullYear(), e.end.getUTCMonth(), e.end.getUTCDate()));
      if (endDay.getTime() <= Date.UTC(e.start.getUTCFullYear(), e.start.getUTCMonth(), e.start.getUTCDate())) endDay.setUTCDate(endDay.getUTCDate() + 1);
      lines.push(`DTSTART;VALUE=DATE:${date(e.start)}`, `DTEND;VALUE=DATE:${date(endDay)}`);
    } else {
      lines.push(`DTSTART;TZID=Asia/Seoul:${dateTime(e.start)}`, `DTEND;TZID=Asia/Seoul:${dateTime(e.end)}`);
    }
    lines.push(`SUMMARY:${escapeText(e.title)}`);
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
    const desc = [e.description, e.url].filter(Boolean).join('\n\n');
    if (desc) lines.push(`DESCRIPTION:${escapeText(desc)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    if (!e.allDay && e.alarmMinutes) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(e.title)}`, `TRIGGER:-PT${e.alarmMinutes}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
