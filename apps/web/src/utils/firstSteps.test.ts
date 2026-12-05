import { describe, it, expect } from 'vitest';
import { firstStepsState } from './firstSteps';

const base = { photoCount: 0, hasProfile: false, shared: false, seen: false, hidden: false };

describe('firstStepsState', () => {
  it('새 회원은 보인다', () => {
    expect(firstStepsState(base).visible).toBe(true);
  });
  it('사진 수를 모르면 아직 안 보인다(깜빡임 방지)', () => {
    expect(firstStepsState({ ...base, photoCount: null }).visible).toBe(false);
  });
  it('사진·프로필이 다 있는 기존 회원은 처음부터 안 보인다', () => {
    expect(firstStepsState({ ...base, photoCount: 3, hasProfile: true }).visible).toBe(false);
  });
  it('한 번 보였으면 1·2를 끝내도 3걸음까지 남는다', () => {
    const s = firstStepsState({ ...base, photoCount: 1, hasProfile: true, seen: true });
    expect(s.visible).toBe(true);
    expect(s.allDone).toBe(false);
  });
  it('다 하면 allDone, 숨기면 안 보인다', () => {
    expect(firstStepsState({ ...base, photoCount: 1, hasProfile: true, shared: true, seen: true }).allDone).toBe(true);
    expect(firstStepsState({ ...base, hidden: true }).visible).toBe(false);
  });
});
