import { describe, expect, it } from 'vitest';
import { Answer, times } from './answer';
import {
  CEILING, EDGE, HOLE, KNOCK_SPEED, LEVELS, PIT, RIM, RISE, TREAD, cameraFor, clapAt, clearance, dropAt, echoes, facing, knockAt, rayThrough, spread, strike, walkerAt,
} from './well';

describe('계단 우물', () => {
  it('한 단 오를 때마다 바닥이 넓어진다', () => {
    for (let i = 0; i < LEVELS; i++) {
      const r = PIT + (i + 0.5) * TREAD;
      expect(clearance([0, i * RISE + 0.1, r])).toBeCloseTo(0.1, 5);
      expect(clearance([-r, i * RISE - 0.1, 0])).toBeLessThan(0);
    }
  });
  it('발밑은 위를, 단의 벽은 안쪽을 본다', () => {
    const [, up] = facing([0, 0.01, 0]);
    expect(up).toBeGreaterThan(0.99);
    const [x] = facing([PIT + TREAD - 0.01, RISE * 0.4, 0]);
    expect(x).toBeLessThan(-0.99);
  });
  it('천장의 둥근 구멍으로는 소리가 빠져나간다', () => {
    expect(strike([0, 1, HOLE.z], [0, 1, 0])).toBeNull();
    expect(strike([0, RIM + 2, EDGE + 1], [0, 1, 0])?.place[1]).toBeCloseTo(CEILING, 1);
  });
});

describe('보는 자리', () => {
  it.each([16 / 9, 390 / 844])('비율 %f에서 화면 가운데가 우물 안을 본다', (aspect) => {
    const camera = cameraFor(aspect);
    expect(clearance(camera.eye)).toBeGreaterThan(0.5);
    const hit = strike(camera.eye, rayThrough(camera, 0, 0));
    expect(hit!.place[1]).toBeLessThan(RIM);
    expect(hit!.place[2]).toBeLessThan(0);
  });
});

describe('메아리', () => {
  const ear = cameraFor(2).eye;
  it('같은 자리의 울림은 늘 같고, 모두 바로 온 소리보다 늦다', () => {
    const at = [0, 0.3, -0.6] as const;
    const heard = echoes(at, ear, 40);
    expect(heard).toEqual(echoes(at, ear, 40));
    expect(heard.length).toBeGreaterThan(80);
    const direct = Math.hypot(ear[0] - at[0], ear[1] - at[1], ear[2] - at[2]) / 343;
    for (const { late, pan } of heard) {
      expect(late).toBeGreaterThan(direct * 0.99);
      expect(Math.abs(pan)).toBeLessThanOrEqual(1);
    }
  });
});

describe('계단을 도는 사람', () => {
  it('늘 여섯째 단을 딛고, 걸음이 튀지 않는다', () => {
    let before = walkerAt(0);
    for (let s = 0.1; s < 160; s += 0.1) {
      const now = walkerAt(s);
      expect(now[1]).toBe(6 * RISE);
      expect(clearance([now[0], now[1] + 0.3, now[2]])).toBeGreaterThan(0.25);
      expect(Math.hypot(now[0] - before[0], now[2] - before[2])).toBeLessThan(0.2);
      before = now;
    }
  });
});

describe('퍼지는 소리', () => {
  it('앞자락은 정한 빠르기로 가고, 끝나면 사라진다', () => {
    const s = knockAt([0, 0, 0], 10);
    expect(spread(s, 12, false).reach).toBeCloseTo(KNOCK_SPEED * 2);
    expect(spread(s, 9.9, false).stay).toBe(0);
    expect(spread(s, 10 + s.life, false).stay).toBe(0);
  });
  it('움직임 줄이기에서는 퍼지지 않고 그 자리에서 밝아졌다 어두워진다', () => {
    const s = dropAt(0);
    expect(spread(s, 1, true).reach).toBe(spread(s, 5, true).reach);
    expect(spread(s, 0.1, true).stay).toBeLessThan(0.1);
    expect(spread(s, 2, true).stay).toBe(1);
  });
  it('아래를 두드린 줄이 위를 두드린 줄보다 길다', () => {
    expect(knockAt([0, 0, 0], 0).wave).toBeGreaterThan(knockAt([0, RIM, 0], 0).wave);
  });
  it('손뼉은 우물 안의 빈 곳에서 난다', () => {
    expect(clearance(clapAt(0).place)).toBeGreaterThan(0.5);
  });
});

describe('답하는 장단', () => {
  /** 0.05초마다 물어 두드린 때를 모은다 */
  const listen = (answer: Answer, from: number, to: number) => {
    const counts: number[] = [], struck: number[] = [];
    for (let t = from; t < to; t += 0.05) {
      const n = answer.begin(t);
      if (n !== null) counts.push(n);
      if (answer.strikes(t)) struck.push(t);
    }
    return { counts, struck };
  };
  it('조용해지면 같은 간격으로 돌려준다', () => {
    const answer = new Answer();
    for (const t of [1, 1.25, 1.5, 2.2]) answer.hear(t);
    expect(answer.standing(2.5)).toBe(true);
    const { counts, struck } = listen(answer, 2.2, 8);
    expect(counts).toEqual([4]);
    expect(struck[0]).toBeGreaterThanOrEqual(3.5);
    struck.slice(1).forEach((t, i) => expect(t - struck[0]!).toBeCloseTo([0.25, 0.5, 1.2][i]!, 0.9));
    expect(answer.standing(8)).toBe(false);
  });
  it('답하는 중에 두드리면 멈추고 새로 듣는다', () => {
    const answer = new Answer();
    for (const t of [0, 0.5, 1]) answer.hear(t);
    expect(answer.begin(2.4)).toBe(3);
    expect(answer.strikes(2.4)).toBe(true);
    answer.hear(2.5);
    expect(answer.strikes(3.5)).toBe(false);
    expect(answer.begin(3.9)).toBe(1);
  });
  it('여덟 번까지만 기억한다', () => {
    const answer = new Answer();
    for (let i = 0; i < 12; i++) answer.hear(i * 0.2);
    expect(answer.begin(9)).toBe(8);
  });
  it('횟수를 우리말로 센다', () => {
    expect([1, 3, 8].map(times)).toEqual(['한 번', '세 번', '여덟 번']);
  });
});
