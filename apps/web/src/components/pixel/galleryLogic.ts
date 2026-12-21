/**
 * 픽셀 전시장 규칙 — 화면(Phaser·꾸미기)과 상관없는 순수 함수. 서버 검증(apps/api-rs pixel_gallery.rs)과 같은 규칙.
 * 3차(12-21): 노들갤러리 전시장 1·2 — 기본 벽은 고정, 이동식 가벽(두 칸)을 놓고 밀고 돌린다. DESIGN_PROMPT_pixel-gallery.md "3차".
 */
import type {
  GalleryAvatar, GalleryFace, GalleryFrame, GalleryLayout, GalleryPartition, GalleryPoint, GalleryRoom, GalleryTheme,
} from '@happiness/api-contract';

export const LIMITS = { frames: 40 } as const;
export const FACES: GalleryFace[] = ['down', 'left', 'right', 'up'];
export const FACE_D: Record<GalleryFace, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const THEMES: GalleryTheme[] = ['wood', 'stone', 'mint', 'night'];
export const DEFAULT_AVATAR: GalleryAvatar = { kind: 0, fur: 0, hair: 0, hairColor: 0, skin: 1, outfit: 0, outfitColor: 0 };
export const AVATAR_COUNTS: Record<keyof GalleryAvatar, number> = { kind: 13, fur: 8, hair: 6, hairColor: 8, skin: 5, outfit: 5, outfitColor: 8 };

/** 저장된 캐릭터 읽기 — 빠진 칸·범위를 벗어난 값은 기본값으로(옛 저장분, 손댄 localStorage) */
export function readAvatar(v: unknown): GalleryAvatar {
  const out = { ...DEFAULT_AVATAR };
  if (!v || typeof v !== 'object') return out;
  for (const k of Object.keys(AVATAR_COUNTS) as (keyof GalleryAvatar)[]) {
    const n = (v as Record<string, unknown>)[k];
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < AVATAR_COUNTS[k]) out[k] = n;
  }
  return out;
}

/** 바닥·벽 네모 — ['F'|'W', x1, y1, x2, y2](양 끝 칸 포함). 차례대로 덮어쓴다 */
export type HallOp = ['F' | 'W', number, number, number, number];

export interface Hall {
  id: GalleryRoom;
  label: string;
  /** 넓이(㎡) — 노들섬 누리집 대관 안내 */
  area: number;
  /** 실제 바깥 치수 안내 */
  size: string;
  w: number;
  h: number;
  /** 가벽 개수(실제 이동식 가벽 수와 같게) */
  partitions: number;
  partitionNote: string;
  /** 평면 — 처음엔 전부 벽, 'F'가 바닥을 깔고 'W'가 다시 벽(고정 벽·기둥·창고·출입구 턱)으로 막는다 */
  ops: HallOp[];
  /** 출입문(기본 벽 칸에 유리문 그림, 액자는 못 건다) */
  door: GalleryPoint[];
  spawn: GalleryPoint;
}

/**
 * 노들갤러리 1관·2관 — 노들섬 누리집 평면도(2023-09)를 한 칸 1.25m(5m 기둥 간격 = 네 칸)로 옮겼다.
 * 1관: 30×35m, 고정 벽(一자 하나 + ㄷ자), 오른쪽 위 작은 방, 창고·화장실 자리는 막힘, 출입문 4개.
 * 2관: 30×20m ㄱ자(왼쪽 아래 10×10m 없음), 기둥 1개, 고정 ㄱ자 벽, 출입문 2개.
 * 서버(apps/api-rs pixel_gallery.rs HALLS)와 숫자가 같아야 한다 — 두 곳 테스트가 벽 칸 수를 같이 본다.
 */
export const HALLS: Record<GalleryRoom, Hall> = {
  hall1: {
    id: 'hall1', label: '전시장 1', area: 837, size: '30×35m', w: 26, h: 30, partitions: 14, partitionNote: '2.25m 8개 · 1.9m 6개',
    ops: [
      ['F', 1, 1, 24, 28],
      ['W', 17, 13, 20, 20], ['W', 17, 21, 24, 28], // 창고·화장실·창고
      ['W', 13, 1, 16, 2], ['W', 1, 9, 2, 12], ['W', 23, 9, 24, 12], ['W', 9, 27, 12, 28], // 출입구 턱(위·왼쪽·오른쪽·아래)
      ['W', 17, 1, 17, 9], ['W', 17, 9, 24, 9], ['F', 19, 9, 21, 9], // 오른쪽 위 방(아래로 트임)
      ['W', 5, 9, 12, 9], // 一자 고정 벽
      ['W', 5, 13, 12, 13], ['W', 12, 13, 12, 21], ['W', 5, 21, 12, 21], // ㄷ자 고정 벽
    ],
    door: [{ x: 14, y: 2 }, { x: 15, y: 2 }, { x: 2, y: 10 }, { x: 2, y: 11 }, { x: 23, y: 10 }, { x: 23, y: 11 }, { x: 10, y: 27 }, { x: 11, y: 27 }],
    spawn: { x: 10, y: 26 },
  },
  hall2: {
    id: 'hall2', label: '전시장 2', area: 492, size: '30×20m ㄱ자', w: 26, h: 18, partitions: 8, partitionNote: '2.25m 6개 · 1.9m 2개',
    ops: [
      ['F', 1, 1, 24, 8], ['F', 9, 9, 24, 16],
      ['W', 13, 1, 16, 2], ['W', 13, 15, 16, 16], // 출입구 턱(위·아래)
      ['W', 12, 9, 12, 9], // 기둥
      ['W', 17, 9, 21, 9], ['W', 17, 9, 17, 12], // ㄱ자 고정 벽
    ],
    door: [{ x: 14, y: 2 }, { x: 15, y: 2 }, { x: 14, y: 15 }, { x: 15, y: 15 }],
    spawn: { x: 14, y: 14 },
  },
};
export const ROOMS: GalleryRoom[] = ['hall1', 'hall2'];

export const key = (x: number, y: number) => `${x},${y}`;
const same = (a: GalleryPoint, x: number, y: number) => a.x === x && a.y === y;

const hallWallCache = new Map<GalleryRoom, GalleryPoint[]>();

/** 전시장 기본 벽 — 바닥이 아닌 모든 칸(위에서 아래, 왼쪽에서 오른쪽 순서). 바깥·창고 자리도 들어 있다 */
export function hallWalls(room: GalleryRoom): GalleryPoint[] {
  const cached = hallWallCache.get(room);
  if (cached) return cached.map(p => ({ ...p }));
  const { w, h, ops } = HALLS[room];
  const floor = new Set<string>();
  ops.forEach(([kind, x1, y1, x2, y2]) => {
    for (let y = y1; y <= y2; y += 1) {
      for (let x = x1; x <= x2; x += 1) {
        if (kind === 'F') floor.add(key(x, y)); else floor.delete(key(x, y));
      }
    }
  });
  const walls: GalleryPoint[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!floor.has(key(x, y))) walls.push({ x, y });
    }
  }
  hallWallCache.set(room, walls);
  return walls.map(p => ({ ...p }));
}

/** 출입문 칸인지 — 액자를 못 건다 */
export function isDoor(layout: Pick<GalleryLayout, 'room'>, x: number, y: number): boolean {
  return !!layout.room && !!HALLS[layout.room]?.door.some(d => same(d, x, y));
}

/** 그릴 벽 — 바닥과 맞닿은(대각선 포함) 벽 칸만. 나머지 벽 칸은 전시장 바깥이라 그리지 않는다 */
export function visibleWalls(layout: Pick<GalleryLayout, 'grid' | 'walls'>): GalleryPoint[] {
  const walls = wallSet(layout);
  const { w, h } = layout.grid;
  return layout.walls.filter(p => {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = p.x + dx;
        const ny = p.y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !walls.has(key(nx, ny))) return true;
      }
    }
    return false;
  });
}

/** 빈 전시장 */
export function hallLayout(room: GalleryRoom, theme: GalleryTheme = 'wood'): GalleryLayout {
  const hall = HALLS[room];
  return { version: 2, room, grid: { w: hall.w, h: hall.h }, theme, walls: hallWalls(room), partitions: [], frames: [], spawn: { ...hall.spawn } };
}

/** 기본 그림 액자의 photoId — 아직 사진을 걸지 않은 자리. 서버(pixel_gallery.rs)도 0을 기본 그림으로 받는다 */
export const DEFAULT_PHOTO = 0;
/** 실제 사진이 걸린 액자인지(기본 그림이 아닌지) */
export const isPhotoFrame = (f: Pick<GalleryFrame, 'photoId'>) => f.photoId > DEFAULT_PHOTO;
export const photoFrameCount = (layout: Pick<GalleryLayout, 'frames'>) => layout.frames.filter(isPhotoFrame).length;
/** 기본 그림 가짓수(pixelArt.ts DEFAULT_ARTS와 같게) — 어느 그림인지는 자리로 정한다 */
export const ART_COUNT = 6;
export const artOf = (f: GalleryPoint) => (f.x * 7 + f.y * 13) % ART_COUNT;

/** 새 전시장에 미리 걸어 두는 기본 그림 자리 — 바깥 벽과 고정 벽에 고르게(출입문·가벽 아님, 앞자리 있음 — 테스트가 본다) */
const DEFAULT_SPOTS: Record<GalleryRoom, [number, number, GalleryFace][]> = {
  hall1: [
    [4, 0, 'down'], [9, 0, 'down'], [21, 0, 'down'], [0, 5, 'right'], [0, 17, 'right'], [25, 16, 'left'], [4, 29, 'up'],
    [6, 9, 'up'], [10, 9, 'down'], [8, 13, 'up'], [12, 17, 'left'], [8, 21, 'down'],
  ],
  hall2: [
    [5, 0, 'down'], [10, 0, 'down'], [20, 0, 'down'], [0, 4, 'right'], [25, 5, 'left'], [4, 9, 'up'], [8, 13, 'right'],
    [19, 9, 'down'], [25, 12, 'left'], [21, 17, 'up'],
  ],
};
export function defaultFrames(room: GalleryRoom): GalleryFrame[] {
  return DEFAULT_SPOTS[room].map(([x, y, face]) => ({ x, y, face, photoId: DEFAULT_PHOTO }));
}

/** 새 전시장 — 기본 그림 액자가 미리 걸려 있다. 작가가 그 자리에 사진을 걸거나 뗀다 */
export function starterLayout(room: GalleryRoom, theme: GalleryTheme = 'wood'): GalleryLayout {
  return { ...hallLayout(room, theme), frames: defaultFrames(room) };
}

/** 꾸미기에 쓸 배치 — 예전(version 1) 자유 방이나 빈 값이면 새 전시장 1, 아니면 기본 벽을 전시장 틀로 맞춘다 */
export function ensureHall(layout: GalleryLayout | null): GalleryLayout {
  if (!layout?.room || !HALLS[layout.room]) return starterLayout('hall1', layout?.theme ?? 'wood');
  const hall = HALLS[layout.room];
  return { ...layout, version: 2, grid: { w: hall.w, h: hall.h }, walls: hallWalls(layout.room), partitions: layout.partitions ?? [] };
}

export const partitionsOf = (layout: Pick<GalleryLayout, 'partitions'>): GalleryPartition[] => layout.partitions ?? [];

/** 가벽이 차지하는 두 칸 */
export function partTiles(p: GalleryPartition): [GalleryPoint, GalleryPoint] {
  return [{ x: p.x, y: p.y }, p.dir === 'h' ? { x: p.x + 1, y: p.y } : { x: p.x, y: p.y + 1 }];
}

/** 전시장 기본 벽만 */
export function wallSet(layout: Pick<GalleryLayout, 'walls'>): Set<string> {
  return new Set(layout.walls.map(w => key(w.x, w.y)));
}

/** 막힌 칸 = 기본 벽 + 가벽 — 걷기·액자 판정은 이것으로 */
export function solidSet(layout: Pick<GalleryLayout, 'walls' | 'partitions'>): Set<string> {
  const s = wallSet(layout);
  partitionsOf(layout).forEach(p => partTiles(p).forEach(t => s.add(key(t.x, t.y))));
  return s;
}

/** 이 칸을 차지한 가벽 번호(없으면 -1) */
export function partitionAt(layout: Pick<GalleryLayout, 'partitions'>, x: number, y: number): number {
  return partitionsOf(layout).findIndex(p => partTiles(p).some(t => same(t, x, y)));
}

export function inGrid(layout: Pick<GalleryLayout, 'grid'>, x: number, y: number) {
  return x >= 0 && y >= 0 && x < layout.grid.w && y < layout.grid.h;
}

/** 액자 앞 관람 자리 */
export function standOf(f: Pick<GalleryFrame, 'x' | 'y' | 'face'>): GalleryPoint {
  const [dx, dy] = FACE_D[f.face];
  return { x: f.x + dx, y: f.y + dy };
}

export function walkable(layout: Pick<GalleryLayout, 'grid'>, solid: Set<string>, x: number, y: number) {
  return inGrid(layout, x, y) && !solid.has(key(x, y));
}

/** 격자 길찾기(상하좌우, 너비 우선). 시작 칸은 빼고 목적지까지. 못 가면 null, 같은 칸이면 [] */
export function findPath(layout: GalleryLayout, from: GalleryPoint, to: GalleryPoint, solid = solidSet(layout)): GalleryPoint[] | null {
  if (!walkable(layout, solid, to.x, to.y)) return null;
  if (from.x === to.x && from.y === to.y) return [];
  const prev = new Map<string, string>();
  const start = key(from.x, from.y);
  const goal = key(to.x, to.y);
  const queue: GalleryPoint[] = [from];
  prev.set(start, '');
  for (let i = 0; i < queue.length; i += 1) {
    const p = queue[i];
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = p.x + dx;
      const ny = p.y + dy;
      const k = key(nx, ny);
      if (prev.has(k) || !walkable(layout, solid, nx, ny)) continue;
      prev.set(k, key(p.x, p.y));
      if (k === goal) {
        const path: GalleryPoint[] = [];
        let cur = k;
        while (cur && cur !== start) {
          const [cx, cy] = cur.split(',').map(Number);
          path.unshift({ x: cx, y: cy });
          cur = prev.get(cur) ?? '';
        }
        return path;
      }
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

/** 지금 칸에서 볼 수 있는 액자(관람 자리에 서 있을 때) — 없으면 -1 */
export function frameAt(layout: GalleryLayout, pos: GalleryPoint): number {
  const here = (f: GalleryFrame) => {
    const s = standOf(f);
    return s.x === pos.x && s.y === pos.y;
  };
  // 한 자리에서 두 액자가 보이면 사진이 걸린 쪽 먼저
  const photo = layout.frames.findIndex(f => isPhotoFrame(f) && here(f));
  return photo >= 0 ? photo : layout.frames.findIndex(here);
}

/** 벽·가벽 칸을 누르면 그 칸의 액자 — 없으면 -1 */
export function frameOnWall(layout: GalleryLayout, x: number, y: number): number {
  return layout.frames.findIndex(f => f.x === x && f.y === y);
}

/** 벽·가벽 칸에 액자를 걸 방향 — 아래(앞쪽)부터, 앞 칸이 빈 칸이고 같은 방향 액자가 없을 때 */
export function autoFace(layout: GalleryLayout, x: number, y: number, solid = solidSet(layout)): GalleryFace | null {
  if (!solid.has(key(x, y)) || isDoor(layout, x, y)) return null;
  for (const face of FACES) {
    const s = standOf({ x, y, face });
    if (!walkable(layout, solid, s.x, s.y)) continue;
    if (layout.frames.some(f => f.x === x && f.y === y && f.face === face)) continue;
    return face;
  }
  return null;
}

/** 시작 자리에서 걸어서 닿지 않는 액자 — 꾸미기에서 빨간 테두리로 알린다 */
export function unreachableFrames(layout: GalleryLayout): number[] {
  const solid = solidSet(layout);
  const seen = new Set<string>([key(layout.spawn.x, layout.spawn.y)]);
  const queue: GalleryPoint[] = [layout.spawn];
  for (let i = 0; i < queue.length; i += 1) {
    const p = queue[i];
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const n = { x: p.x + dx, y: p.y + dy };
      const k = key(n.x, n.y);
      if (seen.has(k) || !walkable(layout, solid, n.x, n.y)) continue;
      seen.add(k);
      queue.push(n);
    }
  }
  return layout.frames.map((f, i) => [f, i] as const).filter(([f]) => {
    const s = standOf(f);
    return !seen.has(key(s.x, s.y));
  }).map(([, i]) => i);
}

/**
 * 가벽·액자·시작 자리가 서로 맞는지 — 가벽을 놓거나 옮길 때마다, 저장 전에도 본다. 문제 없으면 null.
 * 문구는 꾸미기 화면에 그대로 보인다.
 */
export function arrangementProblem(layout: GalleryLayout): string | null {
  const walls = wallSet(layout);
  const taken = new Set<string>();
  for (const p of partitionsOf(layout)) {
    for (const t of partTiles(p)) {
      const k = key(t.x, t.y);
      if (!inGrid(layout, t.x, t.y) || walls.has(k)) return '벽에 닿았어요.';
      if (taken.has(k)) return '다른 가벽에 닿았어요.';
      if (same(layout.spawn, t.x, t.y)) return '시작 자리는 비워 둬야 해요.';
      taken.add(k);
    }
  }
  const solid = solidSet(layout);
  for (const f of layout.frames) {
    if (!solid.has(key(f.x, f.y))) return '액자는 벽이나 가벽에만 걸 수 있어요.';
    if (isDoor(layout, f.x, f.y)) return '출입문에는 액자를 걸 수 없어요.';
    const s = standOf(f);
    if (!walkable(layout, solid, s.x, s.y)) return '액자 앞자리를 막아요.';
  }
  return null;
}

/** 저장 전 검사 — 서버와 같은 규칙. 문제 없으면 null */
export function layoutProblem(layout: GalleryLayout): string | null {
  const hall = layout.room ? HALLS[layout.room] : null;
  if (!hall) return '전시장을 골라 주세요.';
  if (partitionsOf(layout).length > hall.partitions) return `가벽은 ${hall.partitions}개까지 놓을 수 있어요.`;
  if (!walkable(layout, solidSet(layout), layout.spawn.x, layout.spawn.y)) return '시작 자리는 벽이 아닌 칸이어야 해요.';
  if (layout.frames.length > LIMITS.frames) return '액자는 40개까지 걸 수 있어요.';
  const problem = arrangementProblem(layout);
  if (problem) return problem;
  const seen = new Set<string>();
  for (const f of layout.frames) {
    const k = `${f.x},${f.y},${f.face}`;
    if (seen.has(k)) return '같은 자리에 액자를 두 번 걸 수 없어요.';
    seen.add(k);
  }
  return null;
}

/** 관람 도장 — 이 기기에만(작가별), 본 사진 id 목록 */
export function stampStorageKey(profileName: string) {
  return `pixel_stamps_${profileName}`;
}

export function readStamps(profileName: string): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(stampStorageKey(profileName)) || '[]');
    return Array.isArray(v) ? v.filter(n => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

export function writeStamps(profileName: string, ids: number[]) {
  try { localStorage.setItem(stampStorageKey(profileName), JSON.stringify(ids.slice(0, 200))); } catch { /* 저장 공간 없음 — 도장만 안 남는다 */ }
}

const MY_AVATAR_KEY = 'pixel_my_avatar';

/** 방문객이 고른 내 캐릭터(이 기기에만) — 없거나 읽지 못하면 null(작가가 정한 캐릭터로 걷는다) */
export function readMyAvatar(): GalleryAvatar | null {
  try {
    const raw = localStorage.getItem(MY_AVATAR_KEY);
    return raw ? readAvatar(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeMyAvatar(a: GalleryAvatar | null) {
  try {
    if (a) localStorage.setItem(MY_AVATAR_KEY, JSON.stringify(a));
    else localStorage.removeItem(MY_AVATAR_KEY);
  } catch { /* 저장 공간 없음 — 이번 관람에만 쓴다 */ }
}

/** 방 크기에 맞는 확대 — 다 보이면 그 배율(최대 3), 안 보이면 1(카메라가 따라감). 0.5 단위 */
export function fitZoom(viewW: number, viewH: number, gridW: number, gridH: number, tile: number) {
  const z = Math.min(viewW / (gridW * tile), viewH / (gridH * tile));
  return Math.max(1, Math.min(3, Math.floor(z * 2) / 2));
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 4;
export const clampZoom = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
/** 확대 한 단계(0.5배씩) — 두 손가락으로 어중간하게 벌린 값도 가까운 단계로 맞춘 뒤 옮긴다 */
export function stepZoom(z: number, dir: 1 | -1 | 0) {
  return clampZoom(Math.round(z * 2) / 2 + dir * 0.5);
}

export type WalkDir = [number, number];
/**
 * 누른 채 끈 거리 → 걷는 방향. 더 많이 끈 축이 주 방향, 비스듬히 끌었으면(다른 축이 40% 이상) 막혔을 때 써 볼 보조 방향도 준다.
 * dead보다 덜 끌었으면 null(그냥 누르기).
 */
export function dragDirs(dx: number, dy: number, dead = 14): { main: WalkDir; alt: WalkDir | null } | null {
  if (Math.hypot(dx, dy) < dead) return null;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const h: WalkDir = [dx > 0 ? 1 : -1, 0];
  const v: WalkDir = [0, dy > 0 ? 1 : -1];
  if (ax >= ay) return { main: h, alt: ay > ax * 0.4 ? v : null };
  return { main: v, alt: ax > ay * 0.4 ? h : null };
}

/** from에서 걸어서 닿는 칸까지의 걸음 수 */
function stepsFrom(layout: GalleryLayout, from: GalleryPoint, solid: Set<string>): Map<string, number> {
  const dist = new Map<string, number>([[key(from.x, from.y), 0]]);
  const queue: GalleryPoint[] = [from];
  for (let i = 0; i < queue.length; i += 1) {
    const p = queue[i];
    const d = dist.get(key(p.x, p.y)) ?? 0;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const n = { x: p.x + dx, y: p.y + dy };
      const k = key(n.x, n.y);
      if (dist.has(k) || !walkable(layout, solid, n.x, n.y)) continue;
      dist.set(k, d + 1);
      queue.push(n);
    }
  }
  return dist;
}

/**
 * 관람 순서 — 시작 자리에서 가장 가까운 액자, 거기서 또 가장 가까운 액자… 로 한 바퀴(액자 번호 목록).
 * 걸어서 닿지 않는 액자와 기본 그림 액자는 뺀다. 같은 거리면 먼저 건 액자가 먼저.
 */
export function tourOrder(layout: GalleryLayout): number[] {
  const solid = solidSet(layout);
  const left = new Set(layout.frames.map((f, i) => (isPhotoFrame(f) ? i : -1)).filter(i => i >= 0));
  const order: number[] = [];
  let at = layout.spawn;
  while (left.size) {
    const dist = stepsFrom(layout, at, solid);
    let best = -1;
    let bestD = Infinity;
    for (const i of left) {
      const s = standOf(layout.frames[i]);
      const d = dist.get(key(s.x, s.y));
      if (d !== undefined && d < bestD) { best = i; bestD = d; }
    }
    if (best < 0) break;
    order.push(best);
    left.delete(best);
    at = standOf(layout.frames[best]);
  }
  return order;
}

/**
 * "다음 사진" — 관람 순서에서 after(액자 번호, 없으면 -1) 다음부터 한 바퀴 돌며 아직 안 본 사진의 액자를 먼저 고른다.
 * 다 봤으면 그냥 다음 액자. 갈 곳이 없으면 -1.
 */
export function nextInTour(layout: GalleryLayout, order: number[], after: number, seen: Set<number>): number {
  const n = order.length;
  if (!n) return -1;
  const pos = order.indexOf(after);
  const herePhoto = after >= 0 ? layout.frames[after]?.photoId : undefined;
  let fallback = -1;
  for (let k = 1; k <= n; k += 1) {
    const idx = order[(pos + k + n) % n];
    if (idx === after) continue;
    if (fallback < 0) fallback = idx;
    const photo = layout.frames[idx].photoId;
    if (photo !== herePhoto && !seen.has(photo)) return idx;
  }
  return fallback;
}

/** 해피가 설 칸 — 시작 자리 옆 빈 칸(액자 관람 자리는 피한다). 없으면 null */
export function npcSpot(layout: GalleryLayout): GalleryPoint | null {
  const solid = solidSet(layout);
  const stands = new Set(layout.frames.map(f => { const s = standOf(f); return key(s.x, s.y); }));
  const { x, y } = layout.spawn;
  for (const [dx, dy] of [[1, 0], [-1, 0], [1, -1], [-1, -1], [0, -1]]) {
    const p = { x: x + dx, y: y + dy };
    if (walkable(layout, solid, p.x, p.y) && !stands.has(key(p.x, p.y))) return p;
  }
  return null;
}

// ── 꾸미기 편집 — 바뀌지 않으면 null, 막히면 { error }(화면에 그대로 보여 줄 문구) ──
export type EditResult = { layout: GalleryLayout } | { error: string } | null;

const checked = (next: GalleryLayout): EditResult => {
  const problem = arrangementProblem(next);
  return problem ? { error: problem } : { layout: next };
};

/** 빈 바닥에 가벽 — 가로로 먼저(오른쪽·왼쪽), 안 되면 세로(아래·위). 새 가벽은 맨 뒤 번호 */
export function addPartition(layout: GalleryLayout, x: number, y: number): EditResult {
  const hall = layout.room ? HALLS[layout.room] : null;
  if (!hall) return null;
  if (!walkable(layout, solidSet(layout), x, y)) return null;
  const parts = partitionsOf(layout);
  if (parts.length >= hall.partitions) return { error: `가벽을 다 썼어요(${hall.partitions}개). 있는 가벽을 옮겨 보세요.` };
  const tries: GalleryPartition[] = [{ x, y, dir: 'h' }, { x: x - 1, y, dir: 'h' }, { x, y, dir: 'v' }, { x, y: y - 1, dir: 'v' }];
  let firstError = '';
  for (const p of tries) {
    const r = checked({ ...layout, partitions: [...parts, p] });
    if (r && 'layout' in r) return r;
    if (r && 'error' in r && !firstError) firstError = r.error;
  }
  return { error: firstError === '액자 앞자리를 막아요.' ? '여기 두면 액자 앞자리를 막아요.' : '가벽은 빈 칸 두 개가 나란히 있어야 놓을 수 있어요.' };
}

/** 가벽을 (dx, dy)만큼 — 걸린 액자도 같이 간다 */
export function movePartition(layout: GalleryLayout, index: number, dx: number, dy: number): EditResult {
  const parts = partitionsOf(layout);
  const p = parts[index];
  if (!p || (!dx && !dy)) return null;
  const on = new Set(partTiles(p).map(t => key(t.x, t.y)));
  return checked({
    ...layout,
    partitions: parts.map((q, i) => (i === index ? { ...q, x: q.x + dx, y: q.y + dy } : q)),
    frames: layout.frames.map(f => (on.has(key(f.x, f.y)) ? { ...f, x: f.x + dx, y: f.y + dy } : f)),
  });
}

/**
 * 끌어서 옮기기 — 목표 자리(가벽 첫 칸)까지 한 칸씩 밀다가 막히면 그 앞에서 멈춘다.
 * 한 칸도 못 가면 막힌 이유, 이미 그 자리면 null.
 */
export function slidePartition(layout: GalleryLayout, index: number, tx: number, ty: number): EditResult {
  const start = partitionsOf(layout)[index];
  if (!start || (start.x === tx && start.y === ty)) return null;
  let cur = layout;
  let firstError = '';
  for (let guard = 0; guard < 64; guard += 1) {
    const p = partitionsOf(cur)[index];
    const rx = tx - p.x;
    const ry = ty - p.y;
    if (!rx && !ry) break;
    const sx = Math.sign(rx);
    const sy = Math.sign(ry);
    // 남은 거리가 긴 쪽부터, 막히면 다른 쪽
    const order: [number, number][] = Math.abs(rx) >= Math.abs(ry) ? [[sx, 0], [0, sy]] : [[0, sy], [sx, 0]];
    let moved = false;
    for (const [dx, dy] of order) {
      if (!dx && !dy) continue;
      const r = movePartition(cur, index, dx, dy);
      if (r && 'layout' in r) { cur = r.layout; moved = true; break; }
      if (r && 'error' in r && !firstError) firstError = r.error;
    }
    if (!moved) break;
  }
  if (cur === layout) return firstError ? { error: firstError } : null;
  return { layout: cur };
}

const CW: Record<GalleryFace, GalleryFace> = { up: 'right', right: 'down', down: 'left', left: 'up' };
const CCW: Record<GalleryFace, GalleryFace> = { up: 'left', left: 'down', down: 'right', right: 'up' };

/** 가로 ↔ 세로. 가로→세로는 시계 방향, 세로→가로는 반대(두 번 돌리면 제자리). 첫 칸을 축으로, 막히면 둘째 칸을 축으로 */
export function rotatePartition(layout: GalleryLayout, index: number): EditResult {
  const parts = partitionsOf(layout);
  const p = parts[index];
  if (!p) return null;
  const tiles = partTiles(p);
  const cw = p.dir === 'h';
  const turn = (t: GalleryPoint, pv: GalleryPoint): GalleryPoint => (cw
    ? { x: pv.x - (t.y - pv.y), y: pv.y + (t.x - pv.x) }
    : { x: pv.x + (t.y - pv.y), y: pv.y - (t.x - pv.x) });
  let firstError = '';
  for (const pivot of tiles) {
    const moved = tiles.map(t => turn(t, pivot));
    const anchor = { x: Math.min(moved[0].x, moved[1].x), y: Math.min(moved[0].y, moved[1].y) };
    const np: GalleryPartition = { ...anchor, dir: cw ? 'v' : 'h' };
    const r = checked({
      ...layout,
      partitions: parts.map((q, i) => (i === index ? np : q)),
      frames: layout.frames.map((f) => {
        const ti = tiles.findIndex(t => same(t, f.x, f.y));
        if (ti < 0) return f;
        return { ...f, ...moved[ti], face: (cw ? CW : CCW)[f.face] };
      }),
    });
    if (r && 'layout' in r) return r;
    if (r && 'error' in r && !firstError) firstError = r.error;
  }
  return { error: firstError ? `돌릴 자리가 없어요. ${firstError}` : '돌릴 자리가 없어요.' };
}

/** 가벽 빼기 — 걸린 액자도 같이 뗀다 */
export function removePartition(layout: GalleryLayout, index: number): GalleryLayout {
  const parts = partitionsOf(layout);
  const p = parts[index];
  if (!p) return layout;
  const on = new Set(partTiles(p).map(t => key(t.x, t.y)));
  return { ...layout, partitions: parts.filter((_, i) => i !== index), frames: layout.frames.filter(f => !on.has(key(f.x, f.y))) };
}

/** 지우기 — 액자가 있으면 액자부터, 없으면 가벽. 기본 벽은 그대로 */
export function eraseAt(layout: GalleryLayout, x: number, y: number): EditResult {
  if (layout.frames.some(f => same(f, x, y))) {
    return { layout: { ...layout, frames: layout.frames.filter(f => !same(f, x, y)) } };
  }
  const pi = partitionAt(layout, x, y);
  if (pi >= 0) return { layout: removePartition(layout, pi) };
  if (wallSet(layout).has(key(x, y))) return { error: '전시장 기본 벽은 그대로 둬요. 가벽만 뺄 수 있어요.' };
  return null;
}

export function setSpawn(layout: GalleryLayout, x: number, y: number): EditResult {
  if (!walkable(layout, solidSet(layout), x, y)) return { error: '시작 자리는 벽이 아닌 칸이어야 해요.' };
  if (same(layout.spawn, x, y)) return null;
  return { layout: { ...layout, spawn: { x, y } } };
}

/** 벽·가벽 칸에 액자 걸기 — 방향은 앞에 설 자리가 있는 쪽으로 자동 */
export function hangFrame(layout: GalleryLayout, x: number, y: number, photoId: number): EditResult {
  const solid = solidSet(layout);
  if (!solid.has(key(x, y))) return { error: '액자는 벽이나 가벽에만 걸 수 있어요.' };
  if (layout.frames.length >= LIMITS.frames) return { error: '액자는 40개까지 걸 수 있어요.' };
  if (isDoor(layout, x, y)) return { error: '출입문에는 액자를 걸 수 없어요.' };
  const face = autoFace(layout, x, y, solid);
  if (!face) return { error: '이 벽에는 앞에 설 자리가 없어요. 벽 앞 칸을 비워 주세요.' };
  return { layout: { ...layout, frames: [...layout.frames, { x, y, face, photoId }] } };
}

export function replaceFramePhoto(layout: GalleryLayout, index: number, photoId: number): GalleryLayout {
  return { ...layout, frames: layout.frames.map((f, i) => (i === index ? { ...f, photoId } : f)) };
}

export function removeFrame(layout: GalleryLayout, index: number): GalleryLayout {
  return { ...layout, frames: layout.frames.filter((_, i) => i !== index) };
}

/** 격자 한 칸 설명(화면 낭독기·꾸미기 안내) */
export function describeCell(layout: GalleryLayout, x: number, y: number): string {
  const pos = `가로 ${x + 1}, 세로 ${y + 1}`;
  if (same(layout.spawn, x, y)) return `${pos} · 시작 자리`;
  const frames = layout.frames.filter(f => same(f, x, y)).length;
  const pi = partitionAt(layout, x, y);
  if (pi >= 0) return `${pos} · 가벽 ${pi + 1}${frames ? ` · 액자 ${frames}개` : ''}`;
  if (frames) {
    const art = layout.frames.filter(f => same(f, x, y) && !isPhotoFrame(f)).length;
    return `${pos} · ${art === frames ? '기본 그림 액자' : `액자 ${frames}개`}가 걸린 벽`;
  }
  if (isDoor(layout, x, y)) return `${pos} · 출입문`;
  if (wallSet(layout).has(key(x, y))) {
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
      .some(([dx, dy]) => inGrid(layout, x + dx, y + dy) && !wallSet(layout).has(key(x + dx, y + dy)));
    return `${pos} · ${beside ? '벽' : '전시장 바깥'}`;
  }
  return `${pos} · 빈 칸`;
}
