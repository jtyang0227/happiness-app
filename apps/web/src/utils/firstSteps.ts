/**
 * 첫 3걸음 카드 규칙 (DESIGN_PROMPT_first-steps.md) — 화면 없이 테스트할 수 있게 분리.
 * 보이는 조건: 숨기지 않았고, (이미 한 번 보였거나 사진·프로필 중 하나라도 아직이면) 그리고 사진 수를 안 뒤.
 * 이미 사진·프로필이 다 있는 기존 회원은 처음부터 안 보인다(처음 온 사람이 아니므로).
 */
export interface FirstStepsInput {
  photoCount: number | null;
  hasProfile: boolean;
  shared: boolean;
  seen: boolean;
  hidden: boolean;
}

export function firstStepsState({ photoCount, hasProfile, shared, seen, hidden }: FirstStepsInput) {
  const steps = { photo: (photoCount ?? 0) > 0, profile: hasProfile, share: shared };
  const allDone = steps.photo && steps.profile && steps.share;
  const isNewcomer = !steps.photo || !steps.profile;
  const visible = !hidden && photoCount !== null && (seen || isNewcomer);
  return { steps, allDone, visible };
}

export function firstStepsKeys(memberId: number | string) {
  return {
    seen: `first_steps_seen_${memberId}`,
    hidden: `first_steps_hidden_${memberId}`,
    shared: `first_steps_shared_${memberId}`,
  };
}
