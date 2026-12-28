/**
 * 핀의 "화면에서 따라 하기" — 답의 순서(steps)를 읽어 누를 단추 이름을 뽑고, 지금 몇 번째인지 기억한다.
 * 단추 이름은 순서 글 속 작은따옴표 안 글자(서버 `happy_steps.rs`가 웹 화면 글자와 같은지 시험으로 지킨다).
 * 단추를 찾고 표시하는 일은 `components/assistant/HappyFollow.tsx`. 핀은 대신 누르지 않는다.
 * DESIGN_PROMPTS/design/DESIGN_PROMPT_happy-app-guide.md "화면에서 따라 하기"
 */
export interface FollowGroup {
  /** 함께 표시할 이름들 — "'확정'이나 '거절'"처럼 이어진 것은 한 묶음 */
  labels: string[];
  /** 누르면 이 묶음의 일이 끝나는가. "'예약'에서"·"'저장' 탭"처럼 자리만 말하면 false */
  press: boolean;
}
export interface FollowStep { text: string; groups: FollowGroup[] }
export interface FollowState { steps: FollowStep[]; index: number; id: number }
interface GuideLink { path: string }

// ── 글 읽기 ───────────────────────────────────────
const JOIN = /^\s*(이나|나|과|와|하거나|이거나|·|,)\s*$/;
const PLACE = /^\s*(에서|에 |탭|카드|›)/;

function groupsOf(sentence: string): FollowGroup[] {
  const found = [...sentence.matchAll(/'([^']+)'/g)].map((m) => ({ label: m[1], start: m.index!, end: m.index! + m[0].length }));
  const out: FollowGroup[] = [];
  found.forEach((f, i) => {
    const press = !PLACE.test(sentence.slice(f.end));
    const joined = i > 0 && JOIN.test(sentence.slice(found[i - 1].end, f.start));
    if (joined) { const g = out[out.length - 1]; g.labels.push(f.label); g.press = press; }
    else out.push({ labels: [f.label], press });
  });
  return out;
}

export function parseStep(text: string): FollowStep {
  // 표시는 단추 이름이 처음 나오는 문장만 — 뒤 문장은 "'링크 끄기'를 누르면…" 같은 덧붙임이다
  const first = text.split(/(?<=\.)\s+/).find((s) => s.includes("'"));
  // "잘못 올렸으면…"처럼 필요할 때만 하는 일은 글로만
  // "담은 사진은 프로필 › '저장' 탭에 있어요"는 알려 주는 말이라, 지금 화면의 같은 이름 단추를 표시하면 안 된다
  if (!first || /^(잘못|아직)/.test(text) || /있어요\.?$/.test(first.trim())) return { text, groups: [] };
  return { text, groups: groupsOf(first) };
}

const PC = /^PC(는|에서)/;
/** 설정에서 하는 일은 설정 화면에서 바로 시작한다 */
const OPEN_SETTINGS = /톱니를 눌러 설정을 열어요/;
const PHONE = /^휴대폰(은|에는|에서)/;

/** 이 기기에 맞는 문장만 남긴다. "이 답 아래 단추"는 이미 그 화면을 열었으므로 뺀다(설정 열기도) */
export function stepsFor(steps: string[], phone: boolean): FollowStep[] {
  return steps.map((s) => s.split(/(?<=\.)\s+/)
    .filter((x) => !x.includes('이 답 아래') && !OPEN_SETTINGS.test(x))
    .filter((x) => !(phone ? PC.test(x) && !x.includes('휴대폰은') : PHONE.test(x)))
    .join(' ').trim())
    .filter(Boolean).map(parseStep);
}

/** 앱 밖(사파리 공유 단추)이나 이미 연 화면뿐인 순서는 따라 할 것이 없다 */
const NOT_FOLLOWABLE = /^(\/install|\/portfolio\/)/;
const GUEST_OK = /^\/(find-account|login|explore|gatherings$)/;

/** 따라 하기를 시작할 화면. null이면 단추를 보이지 않는다 */
export function followStart(steps: string[] | undefined, links: GuideLink[] | undefined, loggedIn: boolean): string | null {
  if (!steps || steps.length < 2 || !steps.some((s) => parseStep(s).groups.length > 0)) return null;
  const all = steps.join(' ');
  let path = links?.[0]?.path ?? '';
  if (OPEN_SETTINGS.test(steps[0])) path = '/profile?tab=settings';
  // 만들기 화면에도 같은 이름의 저장 단추가 있어, 목록의 '+ 모임 만들기'부터 시작한다
  else if (path === '/gatherings/new') path = '/gatherings';
  // 사진 상세·모임 상세처럼 주소가 정해지지 않은 화면은 고르러 가는 목록에서 시작한다
  else if (/^내 사진을/.test(steps[0])) path = '/profile';
  else if (/^\S*\s*(신고할 사진|마음에 드는 사진|댓글을 쓴 사진)/.test(steps[0])) path = '/explore?tab=photos';
  else if (!path && all.includes('모임')) path = '/gatherings';
  if (!path || NOT_FOLLOWABLE.test(path)) return null;
  if (!loggedIn && !GUEST_OK.test(path)) return null;
  return path;
}

/** 시작할 때 건너뛰어도 되는 순서 수 — 이름이 없는 순서("내 사진을 눌러요")는 회원이 해야 하므로 그 앞까지만 */
export function skippable(steps: FollowStep[]): number {
  const stop = steps.findIndex((s) => s.groups.length === 0);
  return stop < 0 ? steps.length : stop;
}

// ── 이름 맞추기 ────────────────────────────────────
/** 장식(＋ ✎ 📌 →)·띄어쓰기를 뺀 글자 */
export const plainLabel = (s: string) => s.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

/** 화면 글자가 그 이름인가 — 뒤에 배지 숫자가 붙은 것("문의3")은 같다고 본다 */
export function sameLabel(shown: string | null | undefined, label: string): boolean {
  if (!shown || shown.length > label.length + 24) return false;
  const a = plainLabel(shown); const b = plainLabel(label);
  return b.length > 0 && (a === b || (a.startsWith(b) && /^\d+$/.test(a.slice(b.length))));
}

/** 지우는 단추는 같은 이름이 여럿이라 잘못 가리킬 수 있다 — 표시하지 않고 글로만 말한다 */
export const isRisky = (label: string) => /삭제|탈퇴/.test(label);

// ── 지금 어디까지 했나 ──────────────────────────────
let state: FollowState | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const set = (s: FollowState | null) => { state = s; listeners.forEach((l) => l()); };

export const getFollow = () => state;
export function subscribeFollow(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function startFollow(steps: FollowStep[]) { if (steps.length) set({ steps, index: 0, id: ++seq }); }
export function stopFollow() { if (state) set(null); }
/** 그 순서로 옮긴다. 마지막을 넘기면 끝내고 true */
export function goToStep(index: number): boolean {
  if (!state) return false;
  if (index >= state.steps.length) { set(null); return true; }
  if (index !== state.index) set({ ...state, index: Math.max(0, index) });
  return false;
}

/** 단추를 누르기 전에 적거나 고를 칸이 있는데 그 칸 이름은 안 적힌 순서인가("제목을 적고 '만들기'를 눌러요") */
export const needsInput = (step: FollowStep) => step.groups.length === 1 && /(적고|고르고|정하고|고치고) '/.test(step.text);
