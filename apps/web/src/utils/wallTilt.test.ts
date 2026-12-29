import { describe, expect, it } from 'vitest';
import { Marble, pull, type Roll } from './wallTilt';

const run = (m: Marble, lean: { x: number; y: number }, seconds: number, w = 390, h = 776) => {
  let at: Roll = { x: 0, y: 0, speed: 0 };
  for (let i = 0; i < seconds * 60; i++) at = m.roll(lean, 1 / 60, w, h);
  return at;
};

describe('기울여 만지기', () => {
  it('기울인 쪽으로 끌린다 — 화면을 가로로 들어도', () => {
    expect(pull(0, 0)).toEqual({ x: 0, y: 0 });
    expect(pull(0, 20).x).toBeCloseTo(0.342, 3); // 오른쪽이 내려감
    expect(pull(20, 0).y).toBeCloseTo(0.342, 3); // 아래쪽이 내려감
    expect(pull(90, 0).y).toBeCloseTo(1, 5);
    // 왼쪽으로 눕혀 가로로 들면(화면 90도) 휴대폰의 아래쪽이 화면의 오른쪽이다
    const wide = pull(20, 0, 90);
    expect(wide.x).toBeCloseTo(0.342, 3);
    expect(wide.y).toBeCloseTo(0, 5);
    const other = pull(20, 0, 270);
    expect(other.x).toBeCloseTo(-0.342, 3);
  });

  it('처음 든 자세가 기준이라 비스듬히 들고 있어도 구르지 않는다', () => {
    const at = run(new Marble(), pull(48, 4), 3);
    expect(at).toEqual({ x: 0.5, y: 0.5, speed: 0 });
  });

  it('손떨림에는 구르지 않는다', () => {
    const m = new Marble();
    run(m, pull(45, 0), 0.5);
    let at: Roll = { x: 0, y: 0, speed: 0 };
    for (let i = 0; i < 300; i++) at = m.roll(pull(45 + Math.sin(i) * 0.8, Math.cos(i * 1.7) * 0.8), 1 / 60, 390, 776);
    expect(at.speed).toBe(0);
    expect(at.x).toBe(0.5);
  });

  it('오른쪽으로 기울이면 2초 안에 오른쪽 끝에 닿아 멈추고, 벽 밖으로 나가지 않는다', () => {
    const m = new Marble();
    run(m, pull(45, 0), 0.5);
    let far = 0;
    for (let i = 0; i < 120; i++) far = Math.max(far, m.roll(pull(45, 22), 1 / 60, 390, 776).x);
    expect(far).toBe(1);
    const at = run(m, pull(45, 22), 2);
    expect(at.x).toBeGreaterThan(0.97);
    expect(at.speed).toBeLessThan(0.04);
    expect(at.y).toBeGreaterThanOrEqual(0);
  });

  it('세로로 긴 벽에서도 양쪽으로 같은 빠르기로 구른다', () => {
    const a = new Marble();
    const b = new Marble();
    a.roll({ x: 0, y: 0 }, 1 / 60, 400, 800);
    b.roll({ x: 0, y: 0 }, 1 / 60, 400, 800);
    const right = run(a, { x: 0.3, y: 0 }, 0.4, 400, 800);
    const down = run(b, { x: 0, y: 0.3 }, 0.4, 400, 800);
    expect((right.x - 0.5) * 400).toBeCloseTo((down.y - 0.5) * 800, 5);
    expect(right.speed).toBeCloseTo(down.speed, 5);
  });

  it('자세를 바꿔 오래 들고 있으면 그 자세가 새 기준이 된다', () => {
    const m = new Marble();
    run(m, pull(45, 0), 0.5);
    run(m, pull(20, 0), 30);
    const before = m.roll(pull(20, 0), 1 / 60, 390, 776).y;
    // 이제 20도가 기준이라, 여기서 아래로 기울이면 다시 아래로 구른다
    const after = run(m, pull(45, 0), 1).y;
    expect(after).toBeGreaterThan(before + 0.2);
  });
});
