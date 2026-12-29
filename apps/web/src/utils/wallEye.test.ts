import { describe, expect, it } from 'vitest';
import { eyeTrouble, Follow, GRID, type SeenHand } from './wallEye';

/** 어두운 방에 밝은 손(지름 약 6칸). 자리는 카메라 화면 0~1, 잡음은 장마다 다르다 */
function frame(hands: [number, number][], { noise = 0.02, light = 0, seed = 1 } = {}) {
  const out = new Float32Array(GRID.w * GRID.h);
  let s = seed * 7919 + 13;
  for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    let v = 0.25 + 0.1 * Math.sin(x * 0.3) + light + (s / 0x7fffffff - 0.5) * noise;
    for (const [hx, hy] of hands) if (Math.hypot(x - hx * GRID.w, y - hy * GRID.h) < 3.2) v = 0.75;
    out[y * GRID.w + x] = v;
  }
  return out;
}
const run = (steps: Float32Array[]) => { const f = new Follow(); return steps.map(s => f.look(s)); };

describe('카메라로 몸짓 읽기', () => {
  it('손을 거울처럼 좇는다 — 카메라 화면에서 왼쪽으로 가면 벽에서는 오른쪽', () => {
    const seen = run(Array.from({ length: 16 }, (_, i) => frame([[0.75 - i * 0.03, 0.5]], { seed: i })));
    const xs = seen.slice(2).map(h => h[0]?.x);
    expect(seen.slice(1).every(h => h.length === 1 && h[0].id === -1)).toBe(true);
    expect(xs[xs.length - 1]! - xs[0]!).toBeGreaterThan(0.35);
    for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeGreaterThan(xs[i - 1]! - 0.02);
    expect(seen[8][0].y).toBeCloseTo(0.5, 1);
  });

  it('두 손을 서로 바꿔 세지 않는다', () => {
    const seen = run(Array.from({ length: 14 }, (_, i) => frame([[0.2, 0.3 + i * 0.03], [0.8, 0.7 - i * 0.03]], { seed: i }))).slice(2);
    expect(seen.every(h => h.length === 2)).toBe(true);
    const side = (h: SeenHand[], id: number) => Math.sign(h.find(v => v.id === id)!.x - 0.5);
    expect(new Set(seen.map(h => side(h, -1))).size).toBe(1);
    expect(new Set(seen.map(h => side(h, -2))).size).toBe(1);
  });

  it('가만히 있으면 손이 없다 — 화면 잡음과 서 있는 사람은 세지 않는다', () => {
    expect(run(Array.from({ length: 12 }, (_, i) => frame([[0.5, 0.5]], { noise: 0.08, seed: i }))).flat()).toEqual([]);
  });

  it('움직이다 멈추면 손을 거둔다', () => {
    const go = Array.from({ length: 8 }, (_, i) => frame([[0.3 + i * 0.04, 0.5]], { seed: i }));
    const rest = Array.from({ length: 8 }, (_, i) => frame([[0.58, 0.5]], { seed: 20 + i }));
    const seen = run([...go, ...rest]);
    expect(seen[7]).toHaveLength(1);
    expect(seen.slice(9).flat()).toEqual([]);
  });

  it('방에 불이 켜지는 것은 손짓이 아니다', () => {
    const seen = run([0, 0, 0.3, 0.3, 0].map((light, i) => frame([], { light, seed: i })));
    expect(seen.flat()).toEqual([]);
  });

  it('팔을 끝까지 뻗지 않아도 벽 끝에 닿고, 벽을 벗어나지 않는다', () => {
    const seen = run(Array.from({ length: 12 }, (_, i) => frame([[0.4 - i * 0.03, 0.4 - i * 0.03]], { seed: i })));
    const last = seen[11][0];
    expect(last.x).toBeGreaterThan(0.95);
    expect(last.y).toBeLessThan(0.12);
    expect(last.x).toBeLessThanOrEqual(1);
    expect(last.y).toBeGreaterThanOrEqual(0);
  });

  it('못 켜면 까닭을 알린다', () => {
    expect(eyeTrouble({ name: 'NotAllowedError' })).toContain('허용');
    expect(eyeTrouble({ name: 'NotFoundError' })).toContain('찾지 못했어요');
    expect(eyeTrouble({ name: 'NotReadableError' })).toContain('다른 앱');
    expect(eyeTrouble(null)).toContain('켜지 못했어요');
  });
});
