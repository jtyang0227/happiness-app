import { SEOUL, sunDay, sunPosition, kstToUtc } from '@exhibit/sky';
import { ramp } from '@exhibit/ui';

/** 한 바퀴 3분 */
export const LOOP_S = 180;
/** 지구 반지름. 화면 안에서는 3으로 둔다 */
export const EARTH_KM = 6371;
export const RADIUS = 3;

/** 서울을 지구 앞면 쪽으로 굴려 놓는 정도. 1이면 언제나 눈에서 가장 가까운 자리 */
const LEAN = 0.5;

/** 다가가기 시작하는 때와 틈이 선이 되는 때(초) */
const START = 4;
const CLOSED = 130;

/** 한 순간의 장면. 셰이더가 받는 값은 이것뿐이다 */
export interface Scene {
  /** 눈높이에서 한쪽 지구의 땅까지. 두 지구 사이는 이 값의 두 배 */
  gap: number;
  /** 두 지구의 중심보다 얼마나 뒤에 서 있는지. 0이면 둘 사이 한가운데 */
  back: number;
  /** 도시 불빛의 밝기. 해가 눈부셔질수록 어두워 보인다 */
  lights: number;
  /** 0이면 위쪽도 지구, 1이면 위쪽은 새벽하늘 */
  dawn: number;
  /** 화면 전체의 밝기. 바퀴가 바뀔 때만 어두워진다 */
  shade: number;
}

/** 시각(초)만으로 장면을 정한다. 같은 시각이면 어느 화면에서나 같다 */
export function sceneAt(seconds: number): Scene {
  const t = ((seconds % LOOP_S) + LOOP_S) % LOOP_S;
  const far = 1 - Math.max(0, Math.min(1, (t - START) / (CLOSED - START)));
  return {
    gap: 0.00012 + 1.75 * far ** 2,
    back: 14 * far ** 1.7,
    lights: 1 - ramp(t, 98, 122),
    dawn: ramp(t, 131, 153),
    shade: ramp(t, 0, 6) * (1 - ramp(t, 166, 178)),
  };
}

/** 두 지평선 사이의 거리(km) */
export const distanceKm = (scene: Scene): number => (2 * scene.gap * EARTH_KM) / RADIUS;

/** 움직임 없이 볼 때의 네 장면 */
export const MOMENTS = [
  { value: 'far', label: '멀리', at: 22 },
  { value: 'between', label: '사이', at: 92 },
  { value: 'line', label: '선', at: 123 },
  { value: 'one', label: '하나', at: 160 },
] as const;
export type MomentKey = (typeof MOMENTS)[number]['value'];

/** 그날 서울에서 해가 뜨는 방위(°). 북쪽이 0, 동쪽이 90 */
export function sunriseAzimuth(dateKey: string): number {
  const { sunrise } = sunDay(dateKey, SEOUL.lat, SEOUL.lng);
  return sunPosition(kstToUtc(dateKey, sunrise ?? 390), SEOUL.lat, SEOUL.lng).azimuth;
}

export type Vec3 = readonly [number, number, number];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * 화면의 방향을 지구 위의 방향(북극이 z)으로 바꾸는 3×3 행렬. WebGL이 받는 세로 순서.
 * 둘 사이에 서면 발밑과 머리 위가 모두 서울이고, 화면 안쪽은 headingDeg 방위다.
 */
export function earthMatrix(scene: Scene, headingDeg: number): Float32Array {
  const rad = Math.PI / 180;
  const lat = SEOUL.lat * rad, lng = SEOUL.lng * rad, az = headingDeg * rad;
  const up: Vec3 = [Math.cos(lat) * Math.cos(lng), Math.cos(lat) * Math.sin(lng), Math.sin(lat)];
  const north: Vec3 = [-Math.sin(lat) * Math.cos(lng), -Math.sin(lat) * Math.sin(lng), Math.cos(lat)];
  const east: Vec3 = [-Math.sin(lng), Math.cos(lng), 0];
  const ahead = [0, 1, 2].map((i) => north[i]! * Math.cos(az) + east[i]! * Math.sin(az)) as unknown as Vec3;
  const right = cross(ahead, up);
  // 물러서 있을 때는 서울이 눈앞과 지평선의 가운데쯤에 보이도록 지구를 굴려 둔다. 가까워지면 0이 된다
  const lean = Math.atan2(scene.back, RADIUS + scene.gap) * LEAN;
  const c = Math.cos(lean), s = Math.sin(lean);
  const m = new Float32Array(9);
  for (let i = 0; i < 3; i++) {
    m[i] = right[i]!;
    m[3 + i] = up[i]! * c + ahead[i]! * s;
    m[6 + i] = up[i]! * s - ahead[i]! * c;
  }
  return m;
}

/** 눈이 화면을 보는 방법. 셰이더와 손끝 계산이 같은 값을 쓴다 */
export interface View { scene: Scene; aspect: number; zoom: number; turn: number; earth: Float32Array }

export function viewOf(scene: Scene, headingDeg: number, aspect: number): View {
  return {
    scene,
    aspect,
    // 세로로 긴 화면에서는 더 넓게 보고, 해를 조금만 옆으로 비킨다
    zoom: aspect < 1 ? 0.74 : 0.6,
    turn: Math.min(0.24, aspect * 0.14) * (1 - Math.min(1, scene.back / 8)),
    earth: earthMatrix(scene, headingDeg),
  };
}

/** 아래 지구는 -1, 위 지구는 1 */
export type Side = -1 | 1;

/**
 * 화면의 한 점(세로가 -1~1, 위가 1)에 보이는 땅. 하늘이면 null.
 * 셰이더의 world()와 같은 식이다.
 */
export function groundAt({ scene, zoom, turn, earth }: View, x: number, y: number): { side: Side; at: Vec3 } | null {
  const l = Math.hypot(x * zoom, y * zoom, 1);
  const dx = (x * zoom) / l, dy = (y * zoom) / l, dz = -1 / l;
  const c = Math.cos(turn), s = Math.sin(turn);
  const rx = c * dx - s * dz, rz = s * dx + c * dz;
  const { gap, back } = scene;
  const h = 2 * RADIUS * gap + gap * gap + back * back;
  for (const side of [-1, 1] as const) {
    const vx = -side * rx, vy = -side * dy;
    const b = (RADIUS + gap) * vy + back * rz;
    const k = b * b - h;
    if (b >= 0 || k <= 0) continue;
    const t = h / (-b + Math.sqrt(k));
    const n: Vec3 = [(vx * t) / RADIUS, (RADIUS + gap + vy * t) / RADIUS, (back + rz * t) / RADIUS];
    const at = [0, 1, 2].map((i) => earth[i]! * n[0] + earth[3 + i]! * n[1] + earth[6 + i]! * n[2]) as unknown as Vec3;
    return { side, at };
  }
  return null;
}
