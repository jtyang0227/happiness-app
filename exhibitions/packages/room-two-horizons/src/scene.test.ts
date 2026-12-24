import { describe, expect, it } from 'vitest';
import { SEOUL } from '@exhibit/sky';
import { LOOP_S, MOMENTS, distanceKm, earthMatrix, groundAt, sceneAt, sunriseAzimuth, viewOf } from './scene';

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

describe('손끝에 보이는 땅', () => {
  const view = viewOf(sceneAt(92), 118, 16 / 9);
  it('위와 아래는 땅이고 가운데는 하늘이다', () => {
    expect(groundAt(view, 0, 0)).toBeNull();
    expect(groundAt(view, 0, -0.8)?.side).toBe(-1);
    expect(groundAt(view, 0, 0.8)?.side).toBe(1);
  });
  it('마주 보는 두 점은 두 지구의 같은 자리다', () => {
    const sun = viewOf({ ...sceneAt(92), back: 9 }, 118, 1); // 고개를 돌리지 않은 때
    const a = groundAt(sun, 0.05, -0.4)!, b = groundAt(sun, -0.05, 0.4)!;
    a.at.forEach((v, i) => expect(v).toBeCloseTo(b.at[i]!, 9));
    expect(Math.hypot(...a.at)).toBeCloseTo(1, 6);
  });
});
