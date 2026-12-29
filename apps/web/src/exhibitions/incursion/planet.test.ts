import { describe, expect, it } from 'vitest';
import { NAMSAN } from './city';
import { CHART, DEGREE, GLOBE, SHARDS, SPAN, chart, floatAt, onChart, poseAt, trembleAt } from './planet';
import { BACK, FIRST, FRONT, SIDE } from './walk';

const deg = 180 / Math.PI;
/** 선 자리에서 본 공 — 가운데의 높이와 반지름(도) */
const seen = (clock: number, x = 0, z = 4.2) => {
  const { core } = poseAt(clock);
  const d = [core[0] - x, core[1] - 1.7, core[2] - z];
  const far = Math.hypot(...d);
  return { up: Math.asin(d[1] / far) * deg, wide: Math.asin(GLOBE / far) * deg };
};

describe('또 하나의 지구', () => {
  it('처음에는 멀리 통째로 떠 있고, 쉬지 않고 다가온다', () => {
    const first = seen(-24);
    expect(first.wide).toBeLessThan(17);
    expect(first.up - first.wide).toBeGreaterThan(14);
    expect(first.up + first.wide).toBeLessThan(50);
    for (let t = FIRST + 0.1; t < 90; t += 0.1) expect(poseAt(t).height).toBeLessThan(poseAt(t - 0.1).height);
  });

  it('처음 스무 초는 겨우 알아챌 만큼 느리게 움직인다', () => {
    const drop = (seen(-24).up - seen(-24).wide) - (seen(-4).up - seen(-4).wide);
    expect(drop).toBeGreaterThan(2);
    expect(drop).toBeLessThan(8);
    for (let t = -24; t < -6; t += 1) expect(seen(t + 1).wide - seen(t).wide).toBeLessThan(1.2);
  });

  it('어디에 서도 아래 가장자리가 우리 지평선 위에 있고, 자리가 튀지 않는다', () => {
    for (let t = FIRST; t <= 64; t += 0.5) {
      [[0, 4.2], [SIDE, FRONT], [-SIDE, BACK]].forEach(([x, z]) => {
        const { up, wide } = seen(t, x, z);
        expect(up - wide).toBeGreaterThan(5);
      });
      const a = poseAt(t);
      const b = poseAt(t + 0.05);
      // 관람객에게서 본 남산의 방향이 한 장면 사이에 반 도 넘게 움직이지 않는다
      const turn = Math.acos(Math.min(1, [0, 1, 2].reduce((s, i) => s + a.foot[i] * b.foot[i], 0) / Math.hypot(...a.foot) / Math.hypot(...b.foot))) * deg;
      expect(turn).toBeLessThan(0.5);
    }
  });

  it('돌려도 모양이 일그러지지 않고, 다 내려오면 머리 위 서울과 꼭 맞는다', () => {
    for (let t = FIRST; t < 40; t += 1.7) {
      const { turn, foot, core } = poseAt(t);
      turn.forEach((a, i) => turn.forEach((b, j) => expect(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]).toBeCloseTo(i === j ? 1 : 0, 6)));
      expect(Math.hypot(foot[0] - core[0], foot[1] - core[1], foot[2] - core[2])).toBeCloseTo(GLOBE, 3);
    }
    const { foot, turn, height } = poseAt(42);
    expect(turn).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    expect(foot[0]).toBeCloseTo(0);
    expect(foot[1]).toBeCloseTo(height - 1.2, 3);
    expect(foot[2]).toBeCloseTo(-NAMSAN.v);
  });

  it('건물은 구름이 짙은 동안에 드러나고, 구름은 우리를 지나치기 전에 걷힌다', () => {
    for (let t = FIRST; t < 64; t += 0.25) {
      const { city, veil, height, lift } = poseAt(t);
      if (city > 0.05 && city < 0.95) expect(veil).toBeGreaterThan(0.6);
      if (height < lift) expect(veil).toBeLessThan(0.2);
    }
  });

  it('지도 — 바다와 땅, 밝은 도시가 제자리에 있다', () => {
    const map = chart();
    const read = (lon: number, lat: number) => {
      const [u, v] = onChart(lon, lat);
      const x = Math.floor((u / SPAN + 0.5) * CHART);
      const y = Math.floor(((v - NAMSAN.v) / SPAN + 0.5) * CHART);
      return { land: map[(y * CHART + x) * 4], light: map[(y * CHART + x) * 4 + 1] };
    };
    [[124, 36.5], [132, 38.6], [126, 32]].forEach(([lon, lat]) => expect(read(lon, lat).land).toBeLessThan(40));
    [[127.4, 36.35], [128.6, 35.9], [126.5, 40.5], [138.2, 36.4]].forEach(([lon, lat]) => expect(read(lon, lat).land).toBeGreaterThan(210));
    [[126.98, 37.56], [129.06, 35.16], [135.5, 34.69], [121.47, 31.23]].forEach(([lon, lat]) => expect(read(lon, lat).light).toBeGreaterThan(200));
    expect(read(132, 38.6).light).toBeLessThan(40);
    // 한반도가 앞면을 채운다
    expect((9 * DEGREE) / GLOBE).toBeGreaterThan(1);
  });

  it('조각은 하늘에서 땅 쪽으로 떨어지고, 다가올수록 잦다. 재는 내려앉다가 거꾸로 떠오른다', () => {
    SHARDS.forEach((s) => {
      expect(s.from[1]).toBeGreaterThan(s.to[1]);
      expect(s.to[1]).toBeGreaterThan(0);
    });
    const count = (a: number, b: number) => SHARDS.filter((s) => s.start >= a && s.start < b).length;
    expect(count(5, 20)).toBeGreaterThan(count(-25, -10));
    expect(floatAt(-20)).toBeLessThan(-0.4);
    expect(Math.abs(floatAt(16))).toBeLessThan(0.1);
    expect(floatAt(50)).toBeGreaterThan(0.6);
  });

  it('땅울림은 지붕을 살짝만 떨게 하고 곧 가라앉는다', () => {
    let most = 0;
    for (let t = FIRST; t < 90; t += 0.01) most = Math.max(most, Math.abs(trembleAt(t)));
    expect(most).toBeGreaterThan(0.002);
    expect(most).toBeLessThan(0.02);
    [-28, -8, 45, 80].forEach((t) => expect(Math.abs(trembleAt(t))).toBeLessThan(0.0005));
  });
});
