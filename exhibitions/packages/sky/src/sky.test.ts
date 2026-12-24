import { describe, expect, it } from 'vitest';
import { MOON_LIT, SEOUL, STARS, compass, dayLengthHours, equatorialToHorizontal, hhmm, kstToUtc, lightPhase, moonEquatorial, shadowRatio, starPosition, sunDay, sunEquatorial, sunPosition, utcToKst } from './index';

const { lat, lng } = SEOUL;

describe('해의 자리', () => {
  it('하지 한낮의 해 높이는 90 - 위도 + 23.44 에 가깝다', () => {
    const day = sunDay('2026-06-21', lat, lng);
    const alt = sunPosition(kstToUtc('2026-06-21', day.noon), lat, lng).altitude;
    expect(alt).toBeGreaterThan(90 - lat + 23.44 - 0.5);
    expect(alt).toBeLessThan(90 - lat + 23.44 + 0.5);
  });

  it('한낮에는 해가 남쪽에 있다', () => {
    const day = sunDay('2026-12-24', lat, lng);
    const { azimuth } = sunPosition(kstToUtc('2026-12-24', day.noon), lat, lng);
    expect(Math.abs(azimuth - 180)).toBeLessThan(1);
    expect(compass(azimuth)).toBe('남');
  });

  it('하루의 차례: 새벽 → 해 뜸 → 골든아워 끝 → 남중 → 골든아워 시작 → 해 짐 → 저녁 박명', () => {
    const d = sunDay('2026-12-24', lat, lng);
    const order = [d.dawn, d.sunrise, d.morningGoldenEnd, d.noon, d.eveningGoldenStart, d.sunset, d.dusk];
    expect(order.every((v) => v !== null)).toBe(true);
    for (let i = 1; i < order.length; i++) expect(order[i]!).toBeGreaterThan(order[i - 1]!);
  });

  it('낮의 길이: 하지가 동지보다 길고, 훑어 구한 해 뜸·짐과 10분 안에서 맞는다', () => {
    const summer = dayLengthHours(kstToUtc('2026-06-21', 720), lat);
    const winter = dayLengthHours(kstToUtc('2026-12-22', 720), lat);
    expect(summer).toBeGreaterThan(14);
    expect(winter).toBeLessThan(10);
    const d = sunDay('2026-06-21', lat, lng);
    expect(Math.abs(summer * 60 - (d.sunset! - d.sunrise!))).toBeLessThan(10);
  });

  it('빛의 구간과 그림자', () => {
    expect(lightPhase(-20)).toBe('night');
    expect(lightPhase(-3)).toBe('blue');
    expect(lightPhase(3)).toBe('golden');
    expect(lightPhase(40)).toBe('day');
    expect(shadowRatio(45)).toBeCloseTo(1, 5);
    expect(shadowRatio(-1)).toBeNull();
  });

  it('한국 시간 ↔ UTC', () => {
    const utc = kstToUtc('1941-11-05', 22 * 60);
    expect(new Date(utc).toISOString()).toBe('1941-11-05T13:00:00.000Z');
    expect(utcToKst(utc)).toEqual({ dateKey: '1941-11-05', minutes: 1320, seconds: 0 });
    expect(hhmm(1320)).toBe('22:00');
  });
});

describe('별', () => {
  const night = kstToUtc('1941-11-05', 22 * 60);

  it('5.0등급까지 1,630개, 밝은 순서', () => {
    expect(STARS.length).toBe(1630);
    expect(STARS[0]!.hip).toBe(32349); // 시리우스
    expect(STARS.every((s) => s.magnitude <= 5)).toBe(true);
  });

  it('북극성의 높이는 보는 곳의 위도와 거의 같고, 북쪽에 있다', () => {
    const polaris = STARS.find((s) => s.hip === 11767)!;
    const { altitude, azimuth } = starPosition(polaris, night, lat, lng);
    expect(Math.abs(altitude - lat)).toBeLessThan(1.2);
    expect(Math.min(azimuth, 360 - azimuth)).toBeLessThan(2);
  });

  it('그날 밤 10시, 해는 지평선 아래 깊이 있고 별의 절반쯤이 떠 있다', () => {
    expect(sunPosition(night, lat, lng).altitude).toBeLessThan(-18);
    const up = STARS.filter((s) => starPosition(s, night, lat, lng).altitude > 0).length;
    expect(up).toBeGreaterThan(STARS.length * 0.4);
    expect(up).toBeLessThan(STARS.length * 0.7);
  });

  it('머리 위(천정)의 적위는 위도와 같다', () => {
    // 적경이 그 자리 항성시와 같고 적위가 위도인 점은 높이 90°
    for (let ra = 0; ra < 360; ra += 0.25) {
      const { altitude } = equatorialToHorizontal(ra, lat, night, lat, lng);
      if (altitude > 89.8) return;
    }
    throw new Error('천정을 찾지 못함');
  });
});

describe('달과 행성', () => {
  it('1941년 11월 5일 밤 10시 달은 떠 있고 거의 보름이다', () => {
    const { raDeg, decDeg } = moonEquatorial(22 * 60);
    const { altitude } = equatorialToHorizontal(raDeg, decDeg, kstToUtc('1941-11-05', 22 * 60), SEOUL.lat, SEOUL.lng);
    expect(altitude).toBeGreaterThan(20);
    expect(MOON_LIT).toBeGreaterThan(0.9);
  });

  it('보름 무렵 달은 해의 맞은편에 있다', () => {
    const moon = moonEquatorial(22 * 60);
    const sun = sunEquatorial(kstToUtc('1941-11-05', 22 * 60));
    const gap = Math.abs(((moon.raDeg - sun.raDeg + 540) % 360) - 180);
    expect(gap).toBeGreaterThan(150);
  });

  it('달은 1시간 값 사이를 끊김 없이 잇는다', () => {
    const a = moonEquatorial(1379.999);
    const b = moonEquatorial(1380);
    expect(Math.abs(a.raDeg - b.raDeg)).toBeLessThan(0.001);
  });
});
