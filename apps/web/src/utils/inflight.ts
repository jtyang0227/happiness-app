/**
 * 같은 조회가 이미 가는 중이면 새로 보내지 않고 그 결과를 같이 쓴다.
 * 헤더·업무 탭·업무 허브·홈 카드가 한 화면에서 같은 배지 숫자를 각각 불러 2~4번씩 나가던 것(2026-12-12 측정).
 * 끝나면 바로 잊는다 — 캐시가 아니라서 나중에 부르면(실시간 신호 뒤 다시 읽기 등) 언제나 새 값.
 * 배열은 받는 쪽마다 얕은 복사본을 준다(한쪽이 sort 같은 걸 해도 다른 쪽이 흔들리지 않게).
 */
const pending = new Map<string, Promise<unknown>>();

export function shareInflight<T>(key: string, run: () => Promise<T>): Promise<T> {
  let p = pending.get(key) as Promise<T> | undefined;
  if (!p) {
    p = run().finally(() => { pending.delete(key); });
    pending.set(key, p);
  }
  return p.then(v => (Array.isArray(v) ? ([...v] as unknown as T) : v));
}
