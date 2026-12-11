/**
 * 모임 속 도우미 "해피" 카드 규칙 — PLANNING_gathering-helper.md 3-2.
 * 웹 apps/web/src/utils/helperCards.ts와 같은 규칙 — 한쪽을 바꾸면 다른 쪽도 바꾼다.
 * 판단은 여기 규칙이 한다(AI 아님). 지금 할 일을 최대 2장까지, 급한 것부터.
 */

export type HelperRole = 'CREATOR' | 'PARTICIPATING' | 'WAITING' | 'NONE';

export type HelperCard =
  | { kind: 'NUDGE'; text: string }
  | { kind: 'FULL'; text: string }
  | { kind: 'SOON'; text: string }
  | { kind: 'PREP'; text: string; items: string[] }
  | { kind: 'LIVE'; text: string }
  | { kind: 'ENDED_MEMBER'; text: string }
  | { kind: 'ENDED_CREATOR'; text: string };

export interface HelperGathering {
  status: string;
  category?: string | null;
  startDateTime: string;
  endDateTime: string;
  location: string;
  participantCount?: number | null;
  waitingCount?: number | null;
  maxParticipants: number;
  minParticipants?: number | null;
  preparationNote?: string | null;
}

const SOON_HOURS = 36;
const MAX_ITEMS = 8;

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** 준비 안내 글 → 체크할 항목(줄·쉼표·가운뎃점으로 나눔, 최대 8개) */
export function prepItems(note: string | null | undefined): string[] {
  return (note ?? '')
    .split(/[\n,，·、]+/)
    .map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean)
    .map((s) => s.slice(0, 40))
    .slice(0, MAX_ITEMS);
}

/** "오늘/내일/모레 10:00" — 그 밖은 "3월 27일 10:00" */
export function whenLabel(start: Date, now: Date): string {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const [i, w] of ['오늘', '내일', '모레'].entries()) {
    const d = new Date(d0);
    d.setDate(d0.getDate() + i);
    if (dayKey(d) === dayKey(start)) return `${w} ${hhmm(start)}`;
  }
  return `${start.getMonth() + 1}월 ${start.getDate()}일 ${hhmm(start)}`;
}

export function helperCards(g: HelperGathering, role: HelperRole, now: Date = new Date()): HelperCard[] {
  if (role === 'NONE') return [];
  const noun = g.category === 'PERFORMANCE' ? '모임' : '출사';
  const count = g.participantCount ?? 0;
  const start = new Date(g.startDateTime);
  const end = new Date(g.endDateTime);

  if (g.status === 'ENDED') {
    if (role === 'CREATOR') return [{ kind: 'ENDED_CREATOR', text: `다음 ${noun}도 열까요? 이 모임 정보를 그대로 가져와요. 날짜만 새로 고르면 돼요.` }];
    if (role === 'PARTICIPATING') return [{ kind: 'ENDED_MEMBER', text: `${noun} 끝! 앨범에서 마음에 드는 3장을 골라 주세요.` }];
    return [];
  }
  if (g.status === 'ONGOING') {
    if (role === 'CREATOR' || role === 'PARTICIPATING') {
      return [{ kind: 'LIVE', text: `지금 ${noun} 중이에요 · ${hhmm(end)}에 끝나요.` }];
    }
    return [];
  }

  // 시작 전(모집 중·모집 마감·예정)
  const cards: HelperCard[] = [];
  const items = prepItems(g.preparationNote);
  const hours = (start.getTime() - now.getTime()) / 3_600_000;
  if (hours > 0 && hours <= SOON_HOURS && (role === 'CREATOR' || role === 'PARTICIPATING')) {
    const parts = [whenLabel(start, now), g.location];
    if (items.length) parts.push(`준비물 ${items.length}개`);
    cards.push({ kind: 'SOON', text: parts.join(' · ') });
  }
  if (role === 'CREATOR' && g.status === 'RECRUITING') {
    if (count >= g.maxParticipants) {
      const w = g.waitingCount ?? 0;
      cards.push({ kind: 'FULL', text: `정원이 찼어요.${w ? ` 대기 ${w}명.` : ''}` });
    } else if (g.minParticipants && count < g.minParticipants) {
      cards.push({ kind: 'NUDGE', text: `지금 ${count}/${g.maxParticipants}명. 최소 ${g.minParticipants}명까지 ${g.minParticipants - count}명 더 오면 확정돼요.` });
    } else {
      cards.push({ kind: 'NUDGE', text: `지금 ${count}/${g.maxParticipants}명. 자리 ${g.maxParticipants - count}개 남았어요.` });
    }
  }
  if ((role === 'PARTICIPATING' || role === 'WAITING') && items.length) {
    cards.push({ kind: 'PREP', text: role === 'WAITING' ? '자리가 나면 바로 알려 드려요. 그동안 준비물을 챙겨 둘까요?' : '준비물, 하나씩 챙겨 볼까요?', items });
  }
  return cards.slice(0, 2);
}

/** 기본 탭 — 참여·대기·모임장은 이야기, 아니면 정보 */
export function defaultTab(role: HelperRole): 'story' | 'info' {
  return role === 'NONE' ? 'info' : 'story';
}
