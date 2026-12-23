/**
 * 인스타 게시물 도우미(해피 AI 비서 C안, DESIGN_PROMPT_happy-chat.md) — 캡션 초안은 규칙으로 만든다(모델 호출 없음).
 * 이름은 넣지 않고, 인스타 아이디를 등록한 사람만 @로 적는다.
 */
export interface CaptionInput {
  title: string;
  location: string;
  startDateTime: string | null;
  hashtags: string | null;
  shootTheme: string | null;
  /** 함께한 사람(태그를 켠 사람) 인스타 아이디 */
  tags: string[];
  /** 고른 사진을 찍은 사람 인스타 아이디(올리는 순서, 중복 가능) */
  credits: (string | null)[];
}

/** "@abc" · "abc " → "abc". 인스타 아이디로 쓸 수 없는 글자가 있으면 null */
export function cleanHandle(raw: string | null | undefined): string | null {
  const h = (raw || '').trim().replace(/^@+/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? h : null;
}

/** 해시태그 한 개 — 띄어쓰기·# 빼고, 글자·숫자·밑줄만 */
export function cleanTag(raw: string): string | null {
  const t = raw.trim().replace(/^#+/, '').replace(/\s+/g, '').replace(/[^\p{L}\p{N}_]/gu, '');
  return t ? t.slice(0, 30) : null;
}

function dateLabel(s: string | null): string {
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : '';
}

export function buildCaption(c: CaptionInput): string {
  const lines: string[] = [];
  const head = [dateLabel(c.startDateTime), c.location.trim()].filter(Boolean).join(' ');
  lines.push(head ? `${head} 출사 📷` : '출사 📷');
  if (c.title.trim()) lines.push(c.title.trim());

  const tags = [...new Set(c.tags.map(cleanHandle).filter((h): h is string => !!h))];
  if (tags.length) lines.push('', `함께한 사람 ${tags.map((h) => `@${h}`).join(' ')}`);

  // 찍은 사람 크레딧 — 1/3처럼 사진 번호와 함께, 아이디가 없는 사진은 건너뛴다
  const credits = c.credits.map((h, i) => [i + 1, cleanHandle(h)] as const).filter(([, h]) => !!h);
  if (credits.length) lines.push(`사진 ${credits.map(([n, h]) => `${n} @${h}`).join(' · ')}`);

  const words = [...(c.hashtags || '').split(','), c.shootTheme || '', '출사', '사진모임', '해피니스'];
  const hashtags = [...new Set(words.map(cleanTag).filter((t): t is string => !!t))].slice(0, 15);
  lines.push('', hashtags.map((t) => `#${t}`).join(' '));
  return lines.join('\n');
}
