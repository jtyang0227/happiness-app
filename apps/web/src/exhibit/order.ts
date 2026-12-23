/** 순서 섞기 — 날짜로 고정해 섞는다. 같은 날 같은 목록이면 어느 화면에서나 같은 순서라 '같이 넘기기'와도 맞고, 사진이 하나 늘어도 나머지 순서는 그대로다 */

/** 그날을 가리키는 수 (기기의 시간대 기준) */
export const dayKey = (now: Date) => now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();

/** 두 수를 고르게 흩는다 (murmur3 마무리 단계) */
function mix(a: number, b: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function shuffleByDay<T extends { id: number }>(items: T[], day: number): T[] {
  return items.map((item) => ({ item, rank: mix(item.id, day) }))
    .sort((a, b) => a.rank - b.rank || a.item.id - b.item.id)
    .map((x) => x.item);
}
