import { describe, expect, it } from 'vitest';
import { namsan } from './city';
import { BURSTS, JETS, SHOTS, lights } from './volley';
import { FIRST, LAND, START, TOUCH, momentAt } from './walk';

const skyOf = (clock: number) => momentAt(clock - FIRST).sky;
const flying = (clock: number) => SHOTS.filter((s) => s.wide && clock > s.start && clock < s.start + s.span).length;

describe('로켓과 폭발의 시간표', () => {
  it('멀리 떠 있는 동안은 조용하고, 쏘기 시작하면 부딪히기 전까지 하늘이 비지 않는다', () => {
    for (let t = momentAt(START).clock; t < 8; t += 1) expect(flying(t)).toBe(0);
    for (let t = 13; t < TOUCH - 4; t += 1) expect(flying(t)).toBeGreaterThan(0);
  });

  it('로켓의 위쪽 끝은 떠나거나 닿는 순간의 머리 위 땅이다', () => {
    SHOTS.forEach((s) => expect(s.top).toBeCloseTo(skyOf(s.from ? s.start : s.start + s.span), 5));
  });

  it('발사 때 가장 많이 솟고, 아래와 위에서 모두 쏜다', () => {
    const peak = Math.max(...[45, 48, 51, 54].map(flying));
    expect(peak).toBeGreaterThan(Math.max(...[5, 15, 25, 35].map(flying)));
    expect(SHOTS.some((s) => s.from === 0)).toBe(true);
    expect(SHOTS.some((s) => s.from === 1)).toBe(true);
  });

  it('가까운 발사는 산 위에서 하지 않는다', () => {
    SHOTS.filter((s) => s.wide >= 9).forEach((s) => expect(namsan(s.a[0], -s.a[1])).toBeLessThan(4));
  });

  it('폭발은 부딪힌 뒤에 새로 생기지 않는다', () => {
    BURSTS.forEach((b) => expect(b.time).toBeLessThan(TOUCH + 3));
  });

  it('전투기는 관람객의 머리와 도시를 뚫지 않는다', () => {
    JETS.forEach((j) => {
      for (let t = 0; t <= j.span; t += 0.1) {
        const p = [0, 1, 2].map((k) => j.at[k] + j.go[k] * t + j.curve[k] * t * t);
        expect(p[1]).toBeGreaterThan(12);
        expect(p[1]).toBeLessThan(skyOf(j.start + t) - 45);
      }
    });
  });

  it('비추는 빛은 언제나 여섯 개이고 두 도시 사이에 있다', () => {
    for (let t = -6; t < 90; t += 0.7) {
      const sky = skyOf(t);
      const got = lights(t, sky);
      expect(got).toHaveLength(6);
      got.filter((l) => l.power > 0).forEach((l) => {
        expect(l.y).toBeGreaterThan(LAND - 1);
        expect(l.y).toBeLessThan(sky + 1);
      });
    }
  });
});
