import { STARS } from '@exhibit/sky';
import { describe, expect, it } from 'vitest';
import { COUNT_MS, NIGHT_MS, WORDS, clockText, horizonOf, momentAt, nextStar, pickStar, project, scaleOf, starsInView, tallyAt, wordOf, type View } from './night';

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
      const next = nextStar(seen, counted, phone.width);
      expect(next).not.toBeNull();
      counted.add(next!);
    }
    expect(counted.size).toBe(6);
  });
  it('밝은 별부터 센다', () => {
    const seen = starsInView(utcMs, wide);
    expect(STARS[nextStar(seen, new Set(), wide.width)!]!.magnitude).toBeLessThan(1.5);
  });
  it('낱말은 여섯 개가 차례로 돌아온다', () => {
    expect([1, 6, 7].map(wordOf)).toEqual(['추억', '어머니', '추억']);
  });
});

describe('화면 여러 대를 이은 벽', () => {
  const screen = 960;
  const wall: View = { width: screen * 3, height: 540, look: 140, around: true };
  const { utcMs } = momentAt(NIGHT_MS * 0.3);

  it('벽이 길어도 하늘은 한 바퀴를 넘지 않고, 짧으면 화면 한 대와 배율이 같다', () => {
    expect((wall.width / scaleOf(wall)) * (180 / Math.PI)).toBeCloseTo(360, 6);
    const portrait: View = { ...wall, width: 540 * 3, height: 960 };
    expect(scaleOf(portrait)).toBe(scaleOf({ ...portrait, around: false }));
  });
  it('가운데 별자리는 화면 한 대로 볼 때와 거의 같은 모양이다', () => {
    const one: View = { ...wall, width: 540 * 3, height: 960, around: false };
    const a = project({ altitude: 8, azimuth: 146 }, one)!, b = project({ altitude: 8, azimuth: 146 }, { ...one, around: true })!;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(2);
  });
  it('방위가 0도를 넘어가도 하늘이 끊기지 않는다', () => {
    const before = project({ altitude: 20, azimuth: 359.9 }, wall)!, after = project({ altitude: 20, azimuth: 0.1 }, wall)!;
    expect(after.x - before.x).toBeCloseTo(scaleOf(wall) * 0.2 * (Math.PI / 180), 4);
  });
  it('뒤늦게 켠 화면도 처음부터 켜 둔 화면과 같은 별을 센다', () => {
    const start = NIGHT_MS * 1000;
    let running = tallyAt(start, wall, screen);
    for (let t = 0; t <= 60_000; t += 700) running = tallyAt(start + t, wall, screen, running);
    const late = tallyAt(start + 60_000, wall, screen);
    expect(late.stars).toEqual(tallyAt(start + 60_000, wall, screen, running).stars);
    expect(late.stars.length).toBe(60_000 / COUNT_MS);
  });
  it('낱말은 화면과 화면 사이에 걸리지 않는 자리에서 놓인다', () => {
    const seen = starsInView(utcMs, wall);
    const counted = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const next = nextStar(seen, counted, screen)!;
      const x = seen.find((s) => s.index === next)!.x % screen;
      expect(x).toBeGreaterThan(24);
      expect(x).toBeLessThan(screen - 96);
      counted.add(next);
    }
  });
  it('바로 앞에 센 별 가까이에서 다음 별을 고른다', () => {
    const seen = starsInView(utcMs, wall);
    const at = new Map(seen.map((s) => [s.index, s]));
    const [a, b] = tallyAt(NIGHT_MS * 0.3, wall, screen).stars.slice(-2).map((i) => at.get(i)!);
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeLessThan(300);
  });
  it('밤이 바뀌면 처음부터 다시 세고, 아침에는 더 세지 않는다', () => {
    const start = NIGHT_MS * 1000;
    const morning = tallyAt(start + NIGHT_MS * 0.96, wall, screen);
    expect(tallyAt(start + NIGHT_MS, wall, screen, morning).stars).toEqual([]);
    expect(morning.stars.length).toBe(tallyAt(start + NIGHT_MS * 0.9, wall, screen).stars.length);
  });
});
