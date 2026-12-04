// 카나리(일부 회원에게만 먼저 켜기) — PLANNING_canary-release.md

/** GET /flags — 래퍼 없음. 이 회원(비로그인이면 100% 플래그만)에게 켜진 플래그 */
export interface CanaryFlags {
  flags: Record<string, boolean>;
}
