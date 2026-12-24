/**
 * 반복의 어디쯤인지(0~1)를 벽시계에서 바로 구한다.
 * 시작 단추를 누른 때가 아니라 시각에서 나오므로, 같은 방을 띄운 화면 여러 대가 서버 없이 같은 장면을 보인다.
 */
export function loopPhase(nowMs: number, periodMs: number): number {
  const r = nowMs % periodMs;
  return (r < 0 ? r + periodMs : r) / periodMs;
}

/** 구간 [from, to]에서 0→1로 부드럽게 오르는 값 */
export function ramp(x: number, from: number, to: number): number {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}
