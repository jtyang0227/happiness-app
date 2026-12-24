import { STARS } from '@exhibit/sky';
import { describe, expect, it } from 'vitest';
import { NIGHT_MS, WORDS, clockText, horizonOf, momentAt, nextStar, pickStar, project, starsInView, wordOf, type View } from './night';

const wide: View = { width: 1280, height: 800, look: 140 };
const phone: View = { width: 390, height: 844, look: 140 };

describe('하룻밤', () => {
  it('밤 9시에 시작해 아침 6시 50분에 머문다', () => {
    expect(clockText(momentAt(0).minutes)).toBe('밤 9시 00분');
    expect(clockText(momentAt(NIGHT_MS * 0.95).minutes)).toBe('아침 6시 50분');
  });
  it('밤에는 별이 다 보이고 아침에는 지며, 그때 마지막 구절이 나온다', () => {
    expect(momentAt(NIGHT_MS * 0.3)).toMatchObject({ stars: 1, closing: 0, veil: 1 });
    const morning = momentAt(NIGHT_MS * 0.95);
    expect(morning.stars).toBeLessThan(0.05);
    expect(morning.closing).toBe(1);
  });
  it('한 바퀴 돌면 다음 밤이 된다', () => {
    expect(momentAt(NIGHT_MS).night).toBe(momentAt(0).night + 1);
  });
  it('움직임 줄이기에서는 시각이 흘러도 그대로다', () => {
    expect(momentAt(5, true)).toEqual(momentAt(99_999, true));
  });
});

describe('하늘 펴기', () => {
  it('지평선은 곧은 줄이다', () => {
    for (const azimuth of [80, 120, 140, 200]) expect(project({ altitude: 0, azimuth }, wide)!.y).toBeCloseTo(horizonOf(wide), 6);
  });
  it('바라보는 쪽이 가운데, 등 뒤는 그리지 않는다', () => {
    expect(project({ altitude: 30, azimuth: 140 }, wide)!.x).toBeCloseTo(640, 6);
    expect(project({ altitude: 5, azimuth: 320 }, wide)).toBeNull();
  });
});

describe('별 세기', () => {
  const { utcMs } = momentAt(NIGHT_MS * 0.3);
  it('누른 자리의 별을 고르고, 이미 센 별은 건너뛴다', () => {
    const seen = starsInView(utcMs, wide);
    const target = seen[0]!;
    expect(pickStar(seen, target.x, target.y, new Set())).toBe(target.index);
    expect(pickStar(seen, target.x, target.y, new Set([target.index]))).not.toBe(target.index);
    expect(pickStar(seen, -500, -500, new Set())).toBeNull();
  });
  it('휴대폰 너비에서도 단추만으로 여섯 낱말을 다 셀 수 있다', () => {
    const seen = starsInView(utcMs, phone);
    const counted = new Set<number>();
    for (let i = 0; i < WORDS.length; i++) {
      const next = nextStar(seen, phone, counted);
      expect(next).not.toBeNull();
      counted.add(next!);
    }
    expect(counted.size).toBe(6);
  });
  it('밝은 별부터 센다', () => {
    const seen = starsInView(utcMs, wide);
    expect(STARS[nextStar(seen, wide, new Set())!]!.magnitude).toBeLessThan(1.5);
  });
  it('낱말은 여섯 개가 차례로 돌아온다', () => {
    expect([1, 6, 7].map(wordOf)).toEqual(['추억', '어머니', '추억']);
  });
});
