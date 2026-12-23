/**
 * 방의 시계 — 빛이 그림 여섯 점을 하루 순서로 지나고, 밤이 왔다가 다시 새벽이 된다. 96초마다 되풀이.
 * 그림은 모두 시카고 미술관(Art Institute of Chicago)이 CC0로 공개한 모네 원작이다(2026-12-23 작품마다 확인).
 */
export const CYCLE = 96;
/** 그림 한 점에 빛이 머무는 시간(초) */
export const SLOT = 12;

export interface Work {
  /** 하루 가운데 언제 */
  when: string;
  title: string;
  ko: string;
  year: string;
  /** 미술관 작품 번호 — artic.edu/artworks/<id> */
  id: number;
}

/** 벽에 걸린 순서 = 하루의 순서 */
export const WORKS: Work[] = [
  { when: '새벽', title: 'Branch of the Seine near Giverny (Mist)', ko: '지베르니 근처 센강의 지류 (안개)', year: '1897', id: 16564 },
  { when: '아침', title: 'Water Lilies', ko: '수련', year: '1906', id: 16568 },
  { when: '한낮', title: 'Cliff Walk at Pourville', ko: '푸르빌 절벽 산책', year: '1882', id: 14620 },
  { when: '오후', title: 'Water Lily Pond', ko: '수련 연못', year: '1900', id: 87088 },
  { when: '저녁', title: 'Stacks of Wheat (End of Day, Autumn)', ko: '건초 더미 (해 질 녘, 가을)', year: '1890–91', id: 14624 },
  { when: '해질녘', title: 'Houses of Parliament, London', ko: '런던 국회의사당', year: '1900–01', id: 16584 },
];

export interface Light {
  /** 빛이 닿은 자리 — 그림 번호 단위(0 = 첫 그림 한가운데, 6 = 다시 첫 그림) */
  sun: number;
  /** 낮 1 ~ 밤 0 */
  day: number;
  /** 빛의 색 */
  tint: [number, number, number];
}

const TINTS: [number, number, number][] = [
  [0.86, 0.85, 1.0], [0.95, 1.0, 0.97], [1.0, 0.99, 0.93], [1.0, 0.95, 0.83], [1.0, 0.82, 0.66], [0.93, 0.76, 0.88],
];

const ease = (k: number) => k * k * (3 - 2 * k);
const between = (t: number, from: number, to: number) => ease(Math.max(0, Math.min(1, (t - from) / (to - from))));

export function lightAt(seconds: number): Light {
  const t = ((seconds % CYCLE) + CYCLE) % CYCLE;
  // 한 점에 머물다가 다음 그림으로 넘어간다. 여섯 점을 지나면 첫 그림 앞에서 밤을 난다
  const slot = Math.min(5, Math.floor(t / SLOT));
  const sun = slot + between(t - slot * SLOT, SLOT * 0.55, SLOT);
  const day = t < 80 ? 1 - between(t, 66, 74) : between(t, 88, CYCLE);
  const i = Math.floor(sun) % 6;
  const k = sun - Math.floor(sun);
  const a = TINTS[i];
  const b = TINTS[(i + 1) % 6];
  return { sun, day, tint: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k] };
}

/** 지금 빛이 닿은 그림 */
export const workAt = (sun: number) => Math.round(sun) % 6;
