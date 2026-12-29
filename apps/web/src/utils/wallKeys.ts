import type { WallHand } from './wallEngine';

/**
 * 자판으로 벽 만지기 — 자판의 자리가 곧 벽의 자리다. Q를 치면 벽 왼쪽 위, M을 치면 오른쪽 아래가 움직인다.
 * 톡 치면 톡 누른 것과 같고, 누르고 있으면 꾹 누른 것과 같다. 여러 글쇠를 함께 누르면 손도 여럿이 된다.
 * 한글 자판이어도 글쇠의 자리(code)로 읽으므로 그대로 된다.
 */
type Spot = Pick<WallHand, 'x' | 'y'>;

// 실제 자판처럼 아랫줄로 갈수록 오른쪽으로 조금씩 밀린다(글쇠 하나 = 1). 따옴표와 빗금은 브라우저가 찾기 창을 여는 글쇠라 뺀다
const ROWS: [number, string[]][] = [
  [1.5, ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal']],
  [2, ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight']],
  [2.25, ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon']],
  [2.75, ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period']],
];
const LEFT = 1.5;
const RIGHT = 13;
const EDGE = .05;

const SPOTS = new Map<string, Spot & { id: number }>();
ROWS.forEach(([from, codes], row) => codes.forEach((code, i) => {
  const x = EDGE + (1 - EDGE * 2) * ((from + i - LEFT) / (RIGHT - LEFT));
  SPOTS.set(code, { id: -100 - SPOTS.size, x, y: .16 + row * .225 });
}));

/** 이 글쇠가 벽의 어디인지. 벽에 닿지 않는 글쇠면 null */
export const spotOf = (code: string) => SPOTS.get(code) ?? null;

const writing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return Boolean(el?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName ?? ''));
};

/** 글쇠를 손으로 바꿔 준다. at이 null이면 뗀 것. 글을 쓰는 중이거나 브라우저 단축키면 건드리지 않는다 */
export function playKeys(touch: (id: number, at: Spot | null) => void, from: EventTarget = window) {
  const held = new Set<number>();
  const down = (event: Event) => {
    const e = event as KeyboardEvent;
    if (e.ctrlKey || e.metaKey || e.altKey || writing(e.target)) return;
    const spot = spotOf(e.code);
    if (!spot || held.has(spot.id)) return; // 누르고 있으면 되풀이해 온다 — 벽이 켜지기 전부터 누르던 글쇠도 이때 닿는다
    held.add(spot.id);
    touch(spot.id, { x: spot.x, y: spot.y });
  };
  const up = (event: Event) => {
    const spot = spotOf((event as KeyboardEvent).code);
    if (spot && held.delete(spot.id)) touch(spot.id, null);
  };
  // 글쇠를 누른 채 다른 창으로 가면 떼는 소식이 오지 않는다
  const drop = () => { held.forEach(id => touch(id, null)); held.clear(); };
  from.addEventListener('keydown', down);
  from.addEventListener('keyup', up);
  from.addEventListener('blur', drop);
  return () => {
    from.removeEventListener('keydown', down);
    from.removeEventListener('keyup', up);
    from.removeEventListener('blur', drop);
    drop();
  };
}
