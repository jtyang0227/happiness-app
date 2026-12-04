import { describe, expect, it } from 'vitest';
import { bucketOf, isOn, parseCanaryEnv } from '../../src/canary/canary.js';

const ids = Array.from({ length: 10_000 }, (_, i) => i + 1);
const rules = (raw: string) => parseCanaryEnv(raw).rules;

describe('카나리 칸 나누기', () => {
  it('같은 회원은 언제나 같은 칸', () => {
    expect(bucketOf('colorHunt', 42)).toBe(bucketOf('colorHunt', 42));
    for (const id of ids.slice(0, 200)) expect(bucketOf('colorHunt', id)).toBeLessThan(100);
  });

  it('비율대로 대략 나뉜다(5% ± 1%)', () => {
    const on = ids.filter((id) => isOn('colorHunt', id, rules('colorHunt=5'))).length;
    expect(on / ids.length).toBeGreaterThan(0.04);
    expect(on / ids.length).toBeLessThan(0.06);
  });

  it('비율을 올리면 이미 켜진 회원은 그대로 켜져 있다', () => {
    const at5 = ids.filter((id) => isOn('colorHunt', id, rules('colorHunt=5')));
    const at25 = new Set(ids.filter((id) => isOn('colorHunt', id, rules('colorHunt=25'))));
    expect(at5.every((id) => at25.has(id))).toBe(true);
  });

  it('0%는 전원 꺼짐(허용 회원만 켬), 100%는 비로그인까지 켬', () => {
    const r = rules('colorHunt=0:7|9');
    expect(ids.filter((id) => isOn('colorHunt', id, r))).toEqual([7, 9]);
    expect(isOn('colorHunt', undefined, rules('colorHunt=100'))).toBe(true);
    expect(isOn('colorHunt', undefined, rules('colorHunt=99'))).toBe(false);
  });

  it('설정이 없으면 등록된 기본 비율(colorHunt 100%)', () => {
    expect(isOn('colorHunt', undefined, rules(''))).toBe(true);
  });

  it('모르는 플래그·틀린 형식은 건너뛰고 경고', () => {
    const { rules: r, warnings } = parseCanaryEnv('nope=5, colorHunt=abc, colorHunt=300');
    expect(warnings).toHaveLength(2);
    expect(r.get('colorHunt')?.percent).toBe(100); // 300 → 100으로 잘림
  });
});
