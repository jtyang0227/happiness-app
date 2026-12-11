/**
 * 모임 속 도우미 "해피" — 판단은 규칙, 문구만 AI(PLANNING_gathering-helper.md).
 * 여기는 DB 없이 테스트할 수 있는 순수 함수만 둔다.
 */

/** 해피가 답할 때 쓰는 모임 정보 — 참여자 이름·연락처는 넣지 않는다 */
export interface HelperFacts {
  title: string;
  category: string | null;
  status: string;
  location: string;
  locationIntro: string | null;
  start: Date;
  end: Date;
  recruitEnd: Date;
  fee: string | null;
  shootTheme: string | null;
  preparationNote: string | null;
  description: string | null;
  detailDescription: string | null;
  maxParticipants: number;
  minParticipants: number | null;
  participantCount: number;
  waitingCount: number;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** 모임 시각은 한국 시간 벽시계로 저장된다 — UTC 필드를 그대로 읽는다 */
export function kstLabel(d: Date): string {
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${WEEKDAYS[d.getUTCDay()]}) ${kstTime(d)}`;
}
export const kstTime = (d: Date) => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;

/** "~이에요/~예요" — 받침이 있으면 이에요(숫자는 읽는 소리 기준) */
export function iyeyo(word: string): string {
  const w = word.trim();
  const c = w.charCodeAt(w.length - 1);
  let batchim = true;
  if (c >= 0xac00 && c <= 0xd7a3) batchim = (c - 0xac00) % 28 !== 0;
  else if (c >= 48 && c <= 57) batchim = !'2459'.includes(w[w.length - 1]);
  return `${w}${batchim ? '이에요' : '예요'}`;
}

const noun = (f: HelperFacts) => (f.category === 'PERFORMANCE' ? '모임' : '출사');
const firstLine = (s: string | null) => (s ?? '').split('\n').map((x) => x.trim()).find(Boolean) ?? '';
const ASK_OWNER = '모임장에게 물어봐 주세요.';

/** 키워드 → 답. 걸린 것 최대 2개를 위 순서대로(끝·마감이 걸리면 일반 "시간" 답은 뺀다). */
const RULES: { key: string; words: RegExp; answer: (f: HelperFacts) => string }[] = [
  { key: 'END', words: /끝|언제까지|종료|마치/, answer: (f) => `끝나는 시각은 ${iyeyo(kstLabel(f.end))}.` },
  {
    key: 'RECRUIT',
    words: /마감|모집/,
    answer: (f) => (f.status === 'RECRUITING'
      ? `모집 마감은 ${iyeyo(kstLabel(f.recruitEnd))}. 지금 ${f.participantCount}/${f.maxParticipants}명이에요.`
      : `모집은 끝났어요. 참여 ${f.participantCount}명으로 진행해요.`),
  },
  {
    key: 'PREP',
    words: /준비물|챙겨|챙길|가져가|가져와|들고|준비/,
    answer: (f) => (f.preparationNote?.trim() ? `준비 안내: ${f.preparationNote.trim()}` : `모임 정보에 준비물은 적혀 있지 않아요. ${ASK_OWNER}`),
  },
  {
    key: 'FEE',
    words: /회비|참가비|비용|얼마|가격|돈|무료|유료/,
    answer: (f) => (f.fee?.trim() ? `참가비는 ${iyeyo(f.fee)}.` : `모임 정보에 참가비는 적혀 있지 않아요. ${ASK_OWNER}`),
  },
  {
    key: 'COUNT',
    words: /인원|몇 ?명|정원|자리|대기|사람/,
    answer: (f) => {
      const parts = [`지금 참여 ${f.participantCount}명, 정원 ${f.maxParticipants}명이에요.`];
      if (f.waitingCount > 0) parts.push(`대기 ${f.waitingCount}명.`);
      if (f.minParticipants) parts.push(`최소 ${f.minParticipants}명이 모이면 진행해요.`);
      return parts.join(' ');
    },
  },
  {
    key: 'PLACE',
    words: /장소|어디|위치|모이|집합|만나|주소|가는 ?길|오시는/,
    answer: (f) => {
      const intro = firstLine(f.locationIntro);
      return `장소는 ${iyeyo(f.location)}.${intro ? ` ${intro.slice(0, 120)}` : ''}`;
    },
  },
  {
    key: 'THEME',
    words: /테마|주제|뭐 ?찍|무엇을 ?찍|컨셉/,
    answer: (f) => (f.shootTheme?.trim() ? `테마는 ${iyeyo(f.shootTheme)}.` : `모임 정보에 테마는 적혀 있지 않아요. ${ASK_OWNER}`),
  },
  { key: 'TIME', words: /몇 ?시|시간|언제|시작|일시|날짜|며칠|무슨 ?요일/, answer: (f) => `${kstLabel(f.start)}에 시작해서 ${kstTime(f.end)}에 끝나요.` },
];

/** 규칙으로 답할 수 있으면 답, 아니면 null(→ AI 또는 모름) */
export function ruleAnswer(question: string, f: HelperFacts): string | null {
  const q = question.replace(/\s+/g, ' ');
  let hit = RULES.filter((r) => r.words.test(q));
  if (hit.some((r) => r.key === 'END' || r.key === 'RECRUIT')) hit = hit.filter((r) => r.key !== 'TIME');
  if (!hit.length) return null;
  return hit.slice(0, 2).map((r) => r.answer(f)).join(' ');
}

export const NO_ANSWER = `모임 정보에는 없어요. ${ASK_OWNER}`;

/** AI에게 줄 자료 — 화면에 이미 공개된 모임 정보만 */
export function factsText(f: HelperFacts): string {
  const lines = [
    `제목: ${f.title}`,
    `종류: ${f.category === 'PERFORMANCE' ? '공연·전시 함께 보기' : '사진 출사'}`,
    `상태: ${f.status}`,
    `시작: ${kstLabel(f.start)}`,
    `끝: ${kstLabel(f.end)}`,
    `모집 마감: ${kstLabel(f.recruitEnd)}`,
    `장소: ${f.location}`,
    f.locationIntro ? `장소 소개: ${f.locationIntro}` : '',
    `인원: 참여 ${f.participantCount} / 정원 ${f.maxParticipants}${f.minParticipants ? ` / 최소 ${f.minParticipants}` : ''}${f.waitingCount ? ` / 대기 ${f.waitingCount}` : ''}`,
    f.fee ? `참가비: ${f.fee}` : '',
    f.shootTheme ? `테마: ${f.shootTheme}` : '',
    f.preparationNote ? `준비 안내: ${f.preparationNote}` : '',
    f.description ? `소개: ${f.description}` : '',
    f.detailDescription ? `상세: ${f.detailDescription}` : '',
  ];
  return lines.filter(Boolean).join('\n').slice(0, 4000);
}

/** 모델 출력 `{answer, found}` → 화면에 그대로 보여도 되는 글자만. 못 찾았거나 비면 null */
export function normalizeAnswer(raw: unknown): string | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (o.found === false) return null;
  if (typeof o.answer !== 'string') return null;
  const text = o.answer
    .replace(/<[^>]*>/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  return text || null;
}

/** 더 모으기를 지금 보낼 수 없는 이유(보낼 수 있으면 null) */
export function nudgeBlockReason(f: HelperFacts): string | null {
  if (f.status !== 'RECRUITING') return '모집 중인 모임만 더 모을 수 있어요.';
  if (f.participantCount >= f.maxParticipants) return '정원이 다 찼어요.';
  return null;
}

/** 더 모으기 알림 문구 — 규칙으로만 만든다(AI 안 씀), 300자 */
export function nudgeMessage(f: HelperFacts, creatorName: string | null): string {
  const left = Math.max(0, f.maxParticipants - f.participantCount);
  const who = creatorName?.trim() ? `${creatorName.trim()}님의 ` : '';
  return `${who}'${f.title}' ${noun(f)}에 자리가 ${left}개 남았어요 · ${kstLabel(f.start)} · ${f.location}`.slice(0, 300);
}

/** 참여자 → 모임장 신호. LATE = 조금 늦어요, NEXT = 다음에도 갈래요 */
export type SignalKind = 'LATE' | 'NEXT';
export const SIGNAL_TYPE: Record<SignalKind, string> = { LATE: 'HELPER_LATE', NEXT: 'HELPER_NEXT' };
const SIGNAL_SOON_HOURS = 36;

/** 지금 이 신호를 보낼 수 있는지 — 못 보내면 이유. now는 벽시계(한국 시간을 UTC 필드로) */
export function signalBlockReason(kind: SignalKind, f: Pick<HelperFacts, 'status' | 'start' | 'end'>, now: Date): string | null {
  if (kind === 'NEXT') return f.status === 'ENDED' ? null : '모임이 끝난 뒤에 보낼 수 있어요.';
  if (f.status === 'ENDED' || now.getTime() >= f.end.getTime()) return '이미 끝난 모임이에요.';
  if (f.start.getTime() - now.getTime() > SIGNAL_SOON_HOURS * 3_600_000) return '모임 시작 하루쯤 전부터 보낼 수 있어요.';
  return null;
}

/** 모임장이 받는 알림 문구(300자) */
export function signalMessage(kind: SignalKind, f: Pick<HelperFacts, 'title' | 'category'>, name: string | null): string {
  const who = name?.trim() ? `${name.trim()}님` : '참여자 한 분';
  const text = kind === 'LATE'
    ? `${who}이 조금 늦는대요 · '${f.title}'`
    : `${who}이 다음 ${f.category === 'PERFORMANCE' ? '모임' : '출사'}도 함께하고 싶대요 · '${f.title}'`;
  return text.slice(0, 300);
}

/* ── 앱 밖으로 보낼 문구(카톡 단톡방·메일) ─────────────────────────────
 * 판단(어떤 문구를 먼저 보여 줄지)과 사실(날짜·장소·인원·링크)은 규칙으로 만든다.
 * AI는 선택한 사람만, 같은 사실을 더 자연스럽게 "다듬기"만 한다(gathering-helper.service.ts).
 */
export type ShareKind = 'RECRUIT' | 'INFO' | 'LIVE' | 'WRAP';
export const SHARE_LABEL: Record<ShareKind, string> = { RECRUIT: '모집 공지', INFO: '일정 안내', LIVE: '진행 중', WRAP: '끝난 뒤' };
const SHARE_SOON_HOURS = 36;

/** 지금 보낼 수 있는 문구 종류 — 앞의 것이 지금 가장 맞는 문구 */
export function shareKinds(f: Pick<HelperFacts, 'status' | 'start' | 'end'>, now: Date): ShareKind[] {
  if (f.status === 'ENDED') return ['WRAP'];
  if (f.status === 'ONGOING') return ['LIVE'];
  const soon = f.start.getTime() - now.getTime() <= SHARE_SOON_HOURS * 3_600_000;
  if (f.status === 'RECRUITING') return soon ? ['INFO', 'RECRUIT'] : ['RECRUIT', 'INFO'];
  return ['INFO'];
}

/** 시작일이 오늘·내일이면 그렇게 부른다(벽시계 기준) */
function dayWord(start: Date, now: Date): string | null {
  const day = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const diff = Math.round((day(start) - day(now)) / 86_400_000);
  return diff === 0 ? '오늘' : diff === 1 ? '내일' : null;
}

export interface ShareDraft { subject: string; text: string }

/** 규칙 문구. 참여자 이름·연락처는 넣지 않는다. link는 모임 화면 주소 */
export function shareText(kind: ShareKind, f: HelperFacts, link: string, now: Date): ShareDraft {
  const n = noun(f);
  const when = `${kstLabel(f.start)} – ${kstTime(f.end)}`;
  const prep = firstLine(f.preparationNote);
  const lines: string[] = [];
  let subject: string;
  if (kind === 'RECRUIT') {
    subject = `[${f.title}] ${n} 함께해요`;
    const left = Math.max(0, f.maxParticipants - f.participantCount);
    lines.push(subject, when, `장소: ${f.location}`,
      `인원: ${f.participantCount}/${f.maxParticipants}명${left ? ` · ${left}자리 남았어요` : ' · 정원 참(대기 가능)'}`,
      `모집 마감: ${kstLabel(f.recruitEnd)}`);
    if (f.shootTheme?.trim()) lines.push(`테마: ${f.shootTheme.trim()}`);
    if (f.fee?.trim()) lines.push(`참가비: ${f.fee.trim()}`);
    if (prep) lines.push(`준비물: ${prep}`);
    lines.push(`신청: ${link}`);
  } else if (kind === 'INFO') {
    const dw = dayWord(f.start, now);
    subject = `[${f.title}] ${dw ? `${dw} ` : ''}${n} 안내`;
    const intro = firstLine(f.locationIntro);
    lines.push(subject, when, `장소: ${f.location}${intro ? ` (${intro.slice(0, 80)})` : ''}`);
    if (prep) lines.push(`준비물: ${prep}`);
    if (f.fee?.trim()) lines.push(`참가비: ${f.fee.trim()}`);
    lines.push(`참여 ${f.participantCount}명`, '늦으면 앱에서 "조금 늦어요"를 눌러 주세요.', `자세히: ${link}`);
  } else if (kind === 'LIVE') {
    subject = `[${f.title}] 지금 ${n} 중`;
    lines.push(subject, `${kstTime(f.end)}에 끝나요 · ${f.location}`, '찍은 사진은 모임 피드에 바로 올려 주세요.', link);
  } else {
    subject = `[${f.title}] 함께해 주셔서 고마워요`;
    lines.push(subject, '사진은 모임 앨범에 모아 두었어요. 베스트 3장도 골라 주세요.', `앨범: ${link}/album`);
  }
  return { subject: subject.slice(0, 120), text: lines.join('\n').slice(0, 800) };
}

/**
 * AI가 다듬은 문구 → 보낼 수 있는 글자만. 링크는 모델 것을 지우고 우리가 붙이며,
 * 사실(시작 시각 등 mustKeep)이 하나라도 빠지면 null(→ 규칙 문구를 그대로 쓴다).
 */
export function normalizeShareText(raw: unknown, mustKeep: string[], link: string): string | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.text !== 'string') return null;
  const body = o.text
    .replace(/<[^>]*>/g, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[ \t]+/g, ' ')
    .split('\n').map((l) => l.trim()).filter(Boolean)
    .join('\n')
    .slice(0, 600)
    .trim();
  if (!body || mustKeep.some((k) => !body.includes(k))) return null;
  return `${body}\n${link}`;
}

/** 다듬기에서 반드시 남아야 하는 사실 */
export function shareMustKeep(kind: ShareKind, f: HelperFacts): string[] {
  if (kind === 'WRAP') return [];
  if (kind === 'LIVE') return [kstTime(f.end)];
  return [kstTime(f.start)];
}
