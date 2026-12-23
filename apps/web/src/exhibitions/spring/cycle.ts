/**
 * 방의 시계 — 빛, 물, 소리가 모두 이 값 하나를 본다.
 * 고요 → 솟음 → 차오름 → 잦아듦이 96초마다 되풀이된다.
 */
export const CYCLE = 96;

export interface Mood {
  /** 가운데 샘이 솟는 세기 0~1 */
  well: number;
  /** 빛의 수위 — 벽 높이에 대한 비율 */
  rise: number;
  /** 물방울 소리의 잦기 0~1 */
  drops: number;
}

type Key = [at: number, value: number];
const WELL: Key[] = [[0, 0.12], [14, 0.15], [34, 0.85], [62, 1], [80, 0.35], [96, 0.12]];
const RISE: Key[] = [[0, 0.05], [18, 0.06], [40, 0.34], [68, 1.06], [76, 1.06], [96, 0.05]];
const DROPS: Key[] = [[0, 0.3], [18, 0.4], [44, 0.75], [66, 1], [82, 0.5], [96, 0.3]];

function at(keys: Key[], t: number) {
  for (let i = 1; i < keys.length; i += 1) {
    const [t1, b] = keys[i];
    if (t > t1) continue;
    const [t0, a] = keys[i - 1];
    const k = (t - t0) / (t1 - t0);
    return a + (b - a) * k * k * (3 - 2 * k);
  }
  return keys[keys.length - 1][1];
}

export function moodAt(seconds: number): Mood {
  const t = ((seconds % CYCLE) + CYCLE) % CYCLE;
  return { well: at(WELL, t), rise: at(RISE, t), drops: at(DROPS, t) };
}

/** 한 칸(0.8초)마다 물방울이 하나 떨어질 수 있다. 같은 시각이면 늘 같은 자리, 같은 음 */
export const SLOT = 0.8;

export interface Drop {
  x: number;
  z: number;
  /** 음 고르기용 0~1 */
  pitch: number;
  strength: number;
}

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function dropAt(slot: number, chance: number, radius: number): Drop | null {
  if (hash(slot) > chance) return null;
  const a = hash(slot + 0.31) * Math.PI * 2;
  const r = radius * (0.35 + 0.6 * Math.sqrt(hash(slot + 0.57)));
  return { x: Math.cos(a) * r, z: Math.sin(a) * r, pitch: hash(slot + 0.73), strength: 0.5 + 0.5 * hash(slot + 0.91) };
}
