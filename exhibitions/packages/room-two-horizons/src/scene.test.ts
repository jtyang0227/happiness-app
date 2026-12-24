import { describe, expect, it } from 'vitest';
import { SEOUL } from '@exhibit/sky';
import { LOOP_S, MOMENTS, distanceKm, earthMatrix, moveHand, sceneAt, sunriseAzimuth } from './scene';

const seconds = Array.from({ length: LOOP_S * 4 }, (_, i) => i / 4);

describe('흐름', () => {
  it('두 지구는 멀어지지 않고 다가오기만 한다', () => {
    for (let t = 4.25; t < LOOP_S; t += 0.25) {
      expect(sceneAt(t).gap).toBeLessThanOrEqual(sceneAt(t - 0.25).gap);
      expect(sceneAt(t).back).toBeLessThanOrEqual(sceneAt(t - 0.25).back);
    }
  });
  it('끝까지 닿지 않는다', () => {
    for (const t of seconds) expect(sceneAt(t).gap).toBeGreaterThan(0);
  });
  it('위쪽 지구는 틈이 선이 된 뒤에야 하늘이 된다', () => {
    for (const t of seconds) if (sceneAt(t).dawn > 0) expect(distanceKm(sceneAt(t))).toBeLessThan(2);
  });
  it('바퀴가 바뀌는 순간은 캄캄해서 건너뛰는 것이 보이지 않는다', () => {
    expect(sceneAt(0).shade).toBe(0);
    expect(sceneAt(LOOP_S - 0.5).shade).toBe(0);
    expect(sceneAt(LOOP_S + 40)).toEqual(sceneAt(40));
    expect(sceneAt(-10)).toEqual(sceneAt(LOOP_S - 10));
  });
  it('갑자기 밝아지거나 어두워지지 않는다', () => {
    for (let t = 0.1; t < LOOP_S; t += 0.1) {
      const a = sceneAt(t - 0.1), b = sceneAt(t);
      for (const key of ['shade', 'dawn', 'lights'] as const) expect(Math.abs(b[key] - a[key])).toBeLessThan(0.03);
    }
  });
  it('멈춘 네 장면은 모두 밝은 때에 있다', () => {
    for (const m of MOMENTS) expect(sceneAt(m.at).shade).toBe(1);
  });
});

describe('손으로 벌리고 모으기', () => {
  it('바퀴가 바뀌는 어두운 때까지는 가지 않는다', () => {
    expect(100 + moveHand(100, 0, 500)).toBe(155);
    expect(100 + moveHand(100, 0, -500)).toBe(4);
    expect(100 + moveHand(100, -90, -30)).toBe(4);
  });
  it('시계가 어두운 때에 있으면 되돌리기만 된다', () => {
    expect(moveHand(170, 0, 20)).toBe(0);
    expect(moveHand(170, 0, -40)).toBe(-40);
  });
  it('벌린 채로 바퀴가 바뀌어도 보던 자리에서 이어진다', () => {
    const offset = moveHand(178, 0, -60);
    expect(sceneAt(2 + offset).gap).toBeCloseTo(sceneAt(122).gap);
    expect(sceneAt(2 + moveHand(2, offset, -10)).gap).toBeCloseTo(sceneAt(112).gap);
  });
});

describe('바라보는 쪽', () => {
  it('해는 겨울에 남동쪽, 봄에 동쪽, 여름에 북동쪽에서 뜬다', () => {
    expect(Math.abs(sunriseAzimuth('2026-12-22') - 119)).toBeLessThan(2);
    expect(Math.abs(sunriseAzimuth('2026-03-20') - 90)).toBeLessThan(2);
    expect(Math.abs(sunriseAzimuth('2026-06-21') - 60)).toBeLessThan(2);
  });
  it('두 지구가 맞닿으려는 자리는 서울이다', () => {
    const m = earthMatrix(sceneAt(135), 118);
    expect((Math.asin(m[5]!) * 180) / Math.PI).toBeCloseTo(SEOUL.lat, 3);
    expect((Math.atan2(m[4]!, m[3]!) * 180) / Math.PI).toBeCloseTo(SEOUL.lng, 3);
  });
  it('둘 사이에 서면 화면 안쪽이 고른 방위다', () => {
    const m = earthMatrix({ gap: 0.001, back: 0, lights: 0, dawn: 0, shade: 1 }, 90);
    // -z는 정동쪽: 북극 성분이 없다
    expect(m[8]).toBeCloseTo(0, 6);
  });
});
