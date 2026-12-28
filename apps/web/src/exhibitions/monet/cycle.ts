/**
 * 하루의 시각 — 시계가 아니라 관람객이 선 방향이 정한다. 0 = 첫 그림 앞(새벽), 5 = 여섯째 그림 앞(해질녘), 5.5 = 밤, 6 = 다시 새벽.
 * 그림은 모두 시카고 미술관(Art Institute of Chicago)이 CC0로 공개한 모네 원작이다(2026-12-23 작품마다 확인).
 */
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

type Rgb = [number, number, number];

/** 그 시각의 하늘과 빛 */
export interface Light {
  sun: number;
  /** 낮 1 ~ 밤 0 */
  day: number;
  /** 해의 높이(도) */
  high: number;
  /** 하늘 꼭대기, 지평선, 햇빛, 나뭇잎의 색 */
  zenith: Rgb;
  horizon: Rgb;
  glow: Rgb;
  leaf: Rgb;
  /** 물안개 */
  mist: number;
  /** 수련이 벌어진 정도 — 아침에 피고 저녁에 오므린다 */
  bloom: number;
}

const hex = (n: number): Rgb => [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2) as Rgb;

type Key = Omit<Light, 'sun'> & { at: number };
const key = (at: number, day: number, high: number, zenith: number, horizon: number, glow: number, leaf: number, mist: number, bloom: number): Key =>
  ({ at, day, high, zenith: hex(zenith), horizon: hex(horizon), glow: hex(glow), leaf: hex(leaf), mist, bloom });

const DAWN = key(0, 1, 9, 0x8fa3d2, 0xdccbd8, 0xffdcc8, 0x62768f, 0.8, 0.25);
/** 여섯 그림의 시각과 밤. 밤은 마지막 그림과 첫 그림 사이의 빈 자리에 온다 */
const KEYS: Key[] = [
  DAWN,
  key(1, 1, 28, 0x6b9bd8, 0xcde0ea, 0xfff0d0, 0x3f7a48, 0.24, 0.9),
  key(2, 1, 60, 0x3f7fd6, 0xb8dcf2, 0xfffbe8, 0x4c8a34, 0.05, 1),
  key(3, 1, 42, 0x6a9fd4, 0xece4b6, 0xffe6a0, 0x668c2c, 0.08, 1),
  key(4, 1, 14, 0x7c9dbc, 0xf6b588, 0xffa964, 0x7d6d3c, 0.26, 0.55),
  key(5, 1, 6, 0x6276b4, 0xe295a8, 0xff8258, 0x4b5a80, 0.5, 0.2),
  key(5.42, 0, -14, 0x0b1740, 0x2b4478, 0x9fb6ea, 0x16294a, 0.3, 0.05),
  key(5.62, 0, -14, 0x0a153a, 0x2b4274, 0x9fb6ea, 0x15274a, 0.36, 0.05),
  { ...DAWN, at: 6 },
];

/** 0 이상 6 미만으로 */
export const wrap = (sun: number) => ((sun % 6) + 6) % 6;

export function lightAt(sun: number): Light {
  const u = wrap(sun);
  const i = KEYS.findIndex((k) => u < k.at) - 1;
  const [a, b] = [KEYS[i], KEYS[i + 1]];
  const t = (u - a.at) / (b.at - a.at);
  const k = t * t * (3 - 2 * t);
  const mix = (p: number, q: number) => p + (q - p) * k;
  const blend = (p: Rgb, q: Rgb): Rgb => [mix(p[0], q[0]), mix(p[1], q[1]), mix(p[2], q[2])];
  return {
    sun: u,
    day: mix(a.day, b.day),
    high: mix(a.high, b.high),
    zenith: blend(a.zenith, b.zenith),
    horizon: blend(a.horizon, b.horizon),
    glow: blend(a.glow, b.glow),
    leaf: blend(a.leaf, b.leaf),
    mist: mix(a.mist, b.mist),
    bloom: mix(a.bloom, b.bloom),
  };
}

/** 해가 관람객을 따라가는 빠르기(그림/초) */
const CHASE = 1.1;

/** 해는 늘 가까운 쪽으로 돌아 따라간다 — 연못을 가로질러도 빛이 튀지 않는다 */
export function follow(sun: number, to: number, dt: number): number {
  const gap = wrap(to - sun + 3) - 3;
  const step = gap * (1 - Math.exp(-dt * 3));
  return wrap(sun + Math.max(-CHASE * dt, Math.min(CHASE * dt, step)));
}

/** 지금 빛이 닿은 그림 */
export const workAt = (sun: number) => Math.round(wrap(sun)) % 6;
