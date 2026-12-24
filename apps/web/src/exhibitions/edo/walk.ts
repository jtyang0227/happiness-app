/** 에도의 사계 — 걷기 셈과 계절 시간표. three.js 없이 돌아가는 부분만(단위 테스트 대상). 앞 = (−sin yaw, −cos yaw) */
import type { Spot } from '../walkthrough';

/** 네모난 방 한 변의 절반(m)과 높이 */
export const HALF = 6;
export const ROOM_H = 6;
/** 벽에서 이만큼은 떨어져 걷는다 */
export const KEEP = 0.9;
export const EYE = 1.6;
export const SPEED = 1.4;
/** 한 계절이 머무는 시간(초)과 네 계절 한 바퀴 */
export const SLOT = 24;
export const CYCLE = SLOT * 4;
/** 들어설 때의 시각 — 봄이 막 시작됐다 */
export const START = 3;
/** 그림의 높이와 바닥에서 띄운 높이, 그림 사이 간격(가운데에서 가운데까지) */
export const PRINT_H = 4.7;
export const PRINT_Y = 0.55;
export const PITCH = 3.8;

export const SEASONS = ['봄', '여름', '가을', '겨울'] as const;
export type SeasonName = (typeof SEASONS)[number];

export interface Work {
  season: SeasonName;
  title: string;
  ko: string;
  year: string;
  /** 미술관 작품 번호 — artic.edu/artworks/<id> */
  id: number;
}

/**
 * 벽에 걸린 순서 — 벽마다 세 점, 왼쪽부터. 계절은 히로시게가 이 연작을 나눈 그대로다(칠석과 불꽃놀이는 음력으로 가을).
 * 모두 우타가와 히로시게 〈명소 에도 백경〉, 시카고 미술관(Art Institute of Chicago)이 CC0로 공개한 원작(2026-12-24 작품마다 확인).
 * 파일은 public/exhibitions/edo/<순서>.jpg
 */
export const WORKS: Work[] = [
  { season: '봄', title: 'Plum Garden at Kameido', ko: '가메이도 매화 정원', year: '1857', id: 26577 },
  { season: '봄', title: 'Blossoms on the Tama River Embankment', ko: '다마가와 둑의 벚꽃', year: '1856', id: 196749 },
  { season: '봄', title: 'Suijin Shrine and Massaki on the Sumida River', ko: '스미다강 스이진 숲과 맛사키', year: '1856', id: 34058 },
  { season: '여름', title: 'Suido Bridge and Surugadai', ko: '스이도 다리와 스루가다이', year: '1857', id: 34252 },
  { season: '여름', title: 'Sudden Shower over Shin-Ohashi Bridge and Atake', ko: '오하시 다리와 아타케의 소나기', year: '1857', id: 64447 },
  { season: '여름', title: 'Irises at Horikiri', ko: '호리키리의 붓꽃', year: '1857', id: 34100 },
  { season: '가을', title: 'The City Flourishing, Tanabata Festival', ko: '번화한 시가지, 칠석 축제', year: '1857', id: 196796 },
  { season: '가을', title: 'Maple Trees at Mama, Tekona Shrine and Tsugi Bridge', ko: '마마의 단풍, 데코나 신사와 쓰기 다리', year: '1857', id: 26525 },
  { season: '가을', title: 'Fireworks at Ryogoku', ko: '료고쿠의 불꽃놀이', year: '1858', id: 26522 },
  { season: '겨울', title: 'Kinryuzan Temple at Asakusa', ko: '아사쿠사 긴류잔', year: '1856', id: 34096 },
  { season: '겨울', title: 'Drum Bridge and Yuhi Hill at Meguro', ko: '메구로 북다리와 유히 언덕', year: '1857', id: 26615 },
  { season: '겨울', title: 'Fox Fires on New Year’s Eve at the Changing Tree in Oji', ko: '오지 옷 갈아입는 나무 아래 섣달그믐의 여우불', year: '1857', id: 13183 },
];

/** 벽 번호(0 봄 = 들어서서 앞, 1 여름 = 오른쪽, 2 가을 = 뒤, 3 겨울 = 왼쪽)를 바라보는 방향 */
export const wallYaw = (wall: number) => -wall * (Math.PI / 2);

/** 그림 한 점이 걸린 자리(가운데 아래)와 향 */
export function printSpot(index: number) {
  const wall = Math.floor(index / 3);
  const yaw = wallYaw(wall);
  const side = ((index % 3) - 1) * PITCH;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  return { x: fx * HALF + Math.cos(yaw) * side, z: fz * HALF - Math.sin(yaw) * side, yaw, wall };
}

export interface Season {
  /** 지금 계절(벽 번호) */
  wall: number;
  name: SeasonName;
  /** 벽마다 닿는 빛 0~1 — 계절이 바뀔 때 겹쳐서 넘어간다 */
  lit: [number, number, number, number];
}

/** 넘어가는 데 걸리는 시간(초) */
const FADE = 3;

export function seasonAt(seconds: number): Season {
  const t = ((seconds % CYCLE) + CYCLE) % CYCLE;
  const wall = Math.floor(t / SLOT) % 4;
  const into = t - wall * SLOT;
  const lit: [number, number, number, number] = [0, 0, 0, 0];
  // 계절이 끝나 갈 때 다음 벽이 먼저 밝아지기 시작한다
  const leave = Math.max(0, (into - (SLOT - FADE)) / FADE);
  const ease = leave * leave * (3 - 2 * leave);
  lit[wall] = 1 - ease;
  lit[(wall + 1) % 4] = ease;
  return { wall, name: SEASONS[wall], lit };
}

export function keepInside(x: number, z: number): Spot {
  const m = HALF - KEEP;
  return { x: Math.max(-m, Math.min(m, x)), z: Math.max(-m, Math.min(m, z)) };
}

/** 누른 자리가 방 바닥인지 */
export const onFloor = (x: number, z: number) => Math.abs(x) <= HALF && Math.abs(z) <= HALF;

export function stepTo(from: Spot, to: Spot, max: number): Spot {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d <= max) return keepInside(to.x, to.z);
  return keepInside(from.x + (dx / d) * max, from.z + (dz / d) * max);
}

/** 자동 관람이 서는 자리 — 지금 계절의 벽에서 물러나 세 점이 다 보이는 곳, 벽을 따라 천천히 옆으로 걷는다 */
export function tourSpot(seconds: number): Spot & { yaw: number } {
  const t = ((seconds % CYCLE) + CYCLE) % CYCLE;
  const wall = Math.floor(t / SLOT) % 4;
  const yaw = wallYaw(wall);
  const along = ((t - wall * SLOT) / SLOT - 0.5) * 5.2;
  const back = -1.6;
  return {
    x: -Math.sin(yaw) * back + Math.cos(yaw) * along,
    z: -Math.cos(yaw) * back - Math.sin(yaw) * along,
    yaw: yaw - along * 0.09,
  };
}
