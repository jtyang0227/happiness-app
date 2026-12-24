import { describe, expect, it } from 'vitest';
import { Flock } from './flock';
import { sceneAt, viewOf } from './scene';

const at = (seconds: number) => viewOf(sceneAt(seconds), 118, 16 / 9);
/** 늘 같은 차례로 나오는 난수 */
function dice(seed = 7): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function run(flock: Flock, seconds: number, view = at(92)): void {
  for (let t = 0; t < seconds; t += 1 / 60) flock.step(1 / 60, view);
}

describe('불빛 모으고 던지기', () => {
  it('땅을 누르고 있으면 손끝에 모이고, 하늘을 누르면 모이지 않는다', () => {
    const flock = new Flock(dice());
    flock.press(1, 0, -0.7);
    run(flock, 1);
    expect(flock.lights.length).toBeGreaterThan(15);
    for (const l of flock.lights) expect(Math.hypot(l.x, l.y + 0.7)).toBeLessThan(0.25);
    const sky = new Flock(dice());
    sky.press(1, 0, 0);
    run(sky, 1);
    expect(sky.lights).toHaveLength(0);
  });
  it('가만히 놓으면 저쪽 지구로 건너가 내려앉는다', () => {
    const flock = new Flock(dice());
    flock.press(1, 0, -0.7);
    run(flock, 0.5);
    flock.release(1);
    const sent = flock.count;
    run(flock, 4);
    expect(flock.waves.filter((w) => w.side === 1).length).toBeGreaterThan(0);
    expect(flock.waves.filter((w) => w.side === -1)).toHaveLength(0);
    run(flock, 10);
    expect(flock.lights).toHaveLength(0);
    expect(flock.stars).toHaveLength(sent);
  });
  it('위에서 던지면 아래로 떨어진다', () => {
    const flock = new Flock(dice());
    flock.press(1, 0, 0.7);
    run(flock, 0.5);
    for (let i = 1; i <= 12; i++) { flock.move(1, 0, 0.7 - i * 0.03, 1 / 60); flock.step(1 / 60, at(92)); }
    flock.release(1);
    run(flock, 4);
    expect(flock.waves.length).toBeGreaterThan(0);
    for (const w of flock.waves) expect(w.side).toBe(-1);
  });
  it('가운데까지 옮겨서 가만히 놓아도 되돌아가지 않는다', () => {
    const flock = new Flock(dice());
    flock.press(1, 0, -0.7);
    run(flock, 0.5);
    for (let i = 1; i <= 60; i++) { flock.move(1, 0, -0.7 + i * 0.0135, 1 / 60); flock.step(1 / 60, at(92)); }
    run(flock, 0.8);
    flock.release(1);
    run(flock, 5);
    expect(flock.waves.length).toBeGreaterThan(0);
    for (const w of flock.waves) expect(w.side).toBe(1);
  });
  it('톡 치기만 해도 건너간다', () => {
    const flock = new Flock(dice());
    flock.step(1 / 60, at(92));
    flock.press(1, 0, -0.6);
    flock.release(1);
    expect(flock.count).toBe(3);
  });
  it('두 사람이 함께 모을 수 있다', () => {
    const flock = new Flock(dice());
    flock.press(1, -0.4, -0.8);
    flock.press(2, 0.4, 0.8);
    run(flock, 0.6);
    flock.release(1);
    expect(flock.lights.some((l) => l.hand === null)).toBe(true);
    expect(flock.lights.some((l) => l.hand === 2)).toBe(true);
  });
  it('저절로 오가는 불빛은 세지 않지만, 손으로 잡으면 센다', () => {
    const flock = new Flock(dice());
    flock.launch(at(92), 1, -1, false);
    expect(flock.lights).toHaveLength(1);
    run(flock, 0.5);
    expect(flock.count).toBe(0);
    const { x, y } = flock.lights[0]!;
    flock.press(1, x, y);
    flock.step(1 / 60, at(92));
    expect(flock.count).toBeGreaterThan(0);
    expect(flock.lights[0]!.hand).toBe(1);
  });
  it('오래 눌러도 끝없이 늘지 않고, 그릴 점은 자리를 넘지 않는다', () => {
    const flock = new Flock(dice());
    for (let id = 1; id <= 6; id++) flock.press(id, id * 0.2 - 0.7, id % 2 ? -0.8 : 0.8);
    run(flock, 6);
    expect(flock.lights.length).toBeLessThanOrEqual(220);
    expect(flock.write(at(92), 92) * 5).toBeLessThanOrEqual(flock.points.length);
  });
  it('띄운 불빛은 마지막 하늘에서만 별로 보인다', () => {
    const flock = new Flock(dice());
    flock.launch(at(92), 6, -1, true);
    run(flock, 12);
    expect(flock.write(at(100), 100)).toBe(0);
    expect(flock.write(at(160), 160)).toBe(6);
  });
});
