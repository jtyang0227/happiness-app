/**
 * 예매 공지 읽기(DESIGN_PROMPT_ticket-helper-agent.md A안) — 공지 글·링크·캡처에서 공연 이름·장소·공연 일시·예매처·오픈 단계를 뽑는다.
 * 사람이 확인한 뒤 모임 만들기 칸에 채운다. 예매처 로그인·대기열·좌석 화면에는 접근하지 않는다.
 */
import { allowedVendorHost } from './vendor-time.js';

export interface NoticePhase { name: string; opensAt: string }
export interface TicketNotice {
  /** AI = Gemini가 읽음, BASIC = 날짜 규칙으로만 읽음(키 없음·실패) */
  source: 'AI' | 'BASIC';
  title: string;
  venue: string;
  /** "YYYY-MM-DDTHH:mm" 한국 시간 벽시계, 모르면 "" */
  startDateTime: string;
  endDateTime: string;
  vendor: string;
  ticketUrl: string;
  phases: NoticePhase[];
  /** 사람에게 보여 줄 확인 문구 */
  warnings: string[];
}

const DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const dt = (v: unknown) => {
  const s = typeof v === 'string' ? v.trim().slice(0, 16) : '';
  if (!DT.test(s)) return '';
  const d = new Date(`${s}:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 16) !== s ? '' : s;
};

/** 예매처 이름 — 글이나 주소에서 */
const VENDORS: [RegExp, string][] = [
  [/melon|멜론\s*티켓/i, '멜론티켓'],
  [/ticketlink|티켓\s*링크/i, '티켓링크'],
  [/interpark|인터파크|nol\s*티켓|nol\.com|놀\s*티켓/i, 'NOL 티켓(인터파크)'],
  [/yes24|예스\s*24/i, '예스24'],
];
export function guessVendor(...texts: string[]): string {
  const all = texts.join(' ');
  return VENDORS.find(([re]) => re.test(all))?.[1] ?? '';
}

/** 모델이나 규칙이 만든 값을 화면이 믿고 쓸 모양으로 — 길이 자르기, 날짜 형식, 단계 4개·오픈순, 공연 시작 뒤 단계는 뺀다 */
export function normalizeNotice(raw: unknown, source: TicketNotice['source'], url = ''): TicketNotice {
  const r = (raw ?? {}) as Record<string, unknown>;
  const warnings: string[] = Array.isArray(r.warnings) ? r.warnings.map((w) => str(w, 120)).filter(Boolean).slice(0, 3) : [];
  const startDateTime = dt(r.startDateTime);
  let endDateTime = dt(r.endDateTime);
  if (endDateTime && startDateTime && endDateTime <= startDateTime) endDateTime = '';
  const seen = new Set<string>();
  let phases: NoticePhase[] = (Array.isArray(r.phases) ? r.phases : [])
    .map((p) => { const o = (p ?? {}) as Record<string, unknown>; return { name: str(o.name, 30), opensAt: dt(o.opensAt) }; })
    .filter((p) => p.opensAt && !seen.has(p.opensAt) && seen.add(p.opensAt))
    .map((p, i) => ({ name: p.name || `예매 오픈 ${i + 1}`, opensAt: p.opensAt }))
    .sort((a, b) => a.opensAt.localeCompare(b.opensAt));
  if (startDateTime && phases.some((p) => p.opensAt >= startDateTime)) {
    phases = phases.filter((p) => p.opensAt < startDateTime);
    warnings.push('공연 시작보다 늦은 오픈 시각은 뺐어요.');
  }
  if (phases.length > 4) { phases = phases.slice(0, 4); warnings.push('예매 단계는 4개까지만 넣었어요.'); }
  // 예매처 링크는 https만 — 모델이 준 값은 허용 예매처일 때만, 사용자가 준 링크는 그대로(서버가 읽지 않는 표시용)
  const https = (v: unknown): v is string => typeof v === 'string' && /^https:\/\//i.test(v);
  const given = https(url) && allowedVendorHost(url) ? url.slice(0, 500) : '';
  let ticketUrl = https(r.ticketUrl) && allowedVendorHost(r.ticketUrl) ? r.ticketUrl.slice(0, 500) : given;
  if (!ticketUrl && https(url)) ticketUrl = url.slice(0, 500);
  const vendor = str(r.vendor, 50) || guessVendor(ticketUrl, url);
  return {
    source,
    title: str(r.title, 100),
    venue: str(r.venue, 100),
    startDateTime,
    endDateTime,
    vendor,
    ticketUrl,
    phases,
    warnings,
  };
}

// ── 규칙으로 읽기(키 없음·AI 실패) ─────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');
const DATE_RE = /(?:(\d{4})\s*[.\-/년]\s*)?(\d{1,2})\s*(?:월|[.\-/])\s*(\d{1,2})\s*일?/;
const TIME_RE = /(오전|오후|AM|PM)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분)?)/i;

/** 한 줄에서 날짜+시각 하나를 찾는다. 연도가 없으면 기준일 이후 가장 가까운 해로 */
export function findDateTime(line: string, base: Date): { at: string; index: number } | null {
  const d = DATE_RE.exec(line);
  if (!d) return null;
  const rest = line.slice(d.index + d[0].length);
  const t = TIME_RE.exec(rest.replace(/\([^)]*\)/g, (m) => ' '.repeat(m.length)));
  if (!t) return null;
  const month = Number(d[2]); const day = Number(d[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let hour = Number(t[2]); const minute = Number(t[3] ?? t[4] ?? 0);
  const ap = (t[1] ?? '').toUpperCase();
  if ((ap === '오후' || ap === 'PM') && hour < 12) hour += 12;
  if ((ap === '오전' || ap === 'AM') && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  let year = d[1] ? Number(d[1]) : base.getUTCFullYear();
  if (!d[1]) {
    // 연도 없는 날짜가 기준일보다 60일 넘게 앞이면 내년으로 본다
    const guess = Date.UTC(year, month - 1, day);
    if (guess < base.getTime() - 60 * 86400000) year += 1;
  }
  const at = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
  return dt(at) ? { at, index: d.index } : null;
}

/** 공지 글에서 규칙으로 — 예매·오픈이 들어간 줄 = 예매 단계, 공연·일시 줄 = 공연 시작, 장소 줄 = 장소 */
export function readNoticeBasic(text: string, base: Date, url = ''): TicketNotice {
  const lines = text.split(/\r?\n|(?<=[.!?])\s{2,}/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 400);
  const phases: NoticePhase[] = [];
  let start = ''; let venue = ''; let title = '';
  for (const line of lines) {
    if (!title && line.length >= 2 && line.length <= 80 && !DATE_RE.test(line)) title = line.replace(/^\[[^\]]*\]\s*/, '');
    const v = /(?:장소|공연장|전시장|venue)\s*[:：\-]?\s*(.+)$/i.exec(line);
    if (v && !venue) { venue = v[1]; continue; }
    const found = findDateTime(line, base);
    if (!found) continue;
    if (/예매|오픈|티켓|선예매|open/i.test(line)) {
      const name = line.slice(0, found.index).replace(/[:：\-–•·|▶■□◆●*\[\]()]/g, ' ').replace(/일시|시간|오픈\s*$/g, '').replace(/\s+/g, ' ').trim();
      phases.push({ name: name.slice(0, 30), opensAt: found.at });
    } else if (!start && /공연|일시|관람|전시|기간|date/i.test(line)) {
      start = found.at;
    }
  }
  const warnings = ['AI 없이 날짜 규칙으로만 읽었어요. 공지와 꼭 맞춰 보세요.'];
  if (!phases.length) warnings.push('예매 오픈 시각을 찾지 못했어요. 직접 적어 주세요.');
  return normalizeNotice({ title, venue, startDateTime: start, vendor: guessVendor(text, url), phases, warnings }, 'BASIC', url);
}

// ── 링크 읽기 ─────────────────────────────

/** HTML → 줄 글. 스크립트·스타일 제거, 제목·og 설명을 앞에 둔다 */
export function htmlToText(html: string): string {
  const meta = (p: string) => new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']*)["']`, 'i').exec(html)?.[1] ?? '';
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '';
  const body = html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return [meta('og:title') || title, meta('og:description'), body]
    .join('\n').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 20000);
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const MAX_NOTICE_BYTES = 1_500_000;

/** 본문을 상한까지만 받고 나머지는 끊는다 — 예전엔 끝까지 다 받은 뒤 잘라, 큰 응답이 5초 동안 메모리를 잡았다 */
export async function readCapped(res: Response, max: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < max) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks).subarray(0, max);
}

/**
 * 허용 예매처(vendor-time.ts VENDOR_HOSTS)의 공지 페이지만 GET 1번 — 다른 주소로 넘기지 않는다(SSRF 방지), 1.5MB·5초까지.
 * 읽을 글이 거의 없으면(화면을 스크립트로 그리는 사이트) null.
 */
export async function fetchNoticeText(url: string, fetcher: Fetcher = fetch): Promise<string | null> {
  // SSRF 방지(GUIDE_ai-agent-security.md 3절): https + 허용 예매처만, 리다이렉트 안 따라감, 크기·시간 상한
  if (!/^https:\/\//i.test(url) || !allowedVendorHost(url)) return null;
  try {
    const res = await fetcher(url, { method: 'GET', redirect: 'manual', headers: { 'User-Agent': 'HappinessNoticeReader/1.0', Accept: 'text/html' }, signal: AbortSignal.timeout(5000) });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('text/html')) return null;
    const text = htmlToText((await readCapped(res, MAX_NOTICE_BYTES)).toString('utf8'));
    return text.length >= 40 ? text : null;
  } catch {
    return null;
  }
}

export const NOTICE_SYSTEM = `너는 한국 공연·전시 예매 공지를 읽어 모임 만들기 칸을 채우는 도우미다. 공지(글 또는 사진)에서 아래 JSON 하나만 출력한다(설명·코드 블록 금지):
{"title":"","venue":"","startDateTime":"","endDateTime":"","vendor":"","phases":[{"name":"","opensAt":""}],"warnings":[""]}
규칙:
- 날짜·시각은 "YYYY-MM-DDTHH:mm" 한국 시간. 공지에 연도가 없으면 오늘 날짜 기준으로 가장 가까운 앞날의 해로 쓴다.
- title: 공연·전시 이름(예: 아티스트 + 공연 이름). venue: 공연장·전시장 이름만.
- startDateTime: 첫 공연(관람) 시작 시각. 여러 회차면 첫 회차, warnings에 "회차가 여러 개예요"를 넣는다. endDateTime: 알면 끝나는 시각, 모르면 "".
- phases: 예매가 열리는 시각들(팬클럽 선예매, 일반 예매 등), name은 공지에 쓰인 단계 이름, 최대 4개.
- vendor: 예매처 이름(멜론티켓, NOL 티켓, 티켓링크, 예스24 등).
- 공지에 없는 값은 지어내지 말고 ""로 둔다. 확실하지 않은 값이 있으면 warnings에 한 줄로 적는다(최대 3개).`;
