/**
 * 픽셀 전시장 규칙 — 화면(Phaser·꾸미기)과 상관없는 순수 함수. 서버 검증(apps/api-rs pixel_gallery.rs)과 같은 한도.
 */
import type { GalleryAvatar, GalleryFace, GalleryFrame, GalleryLayout, GalleryPoint, GalleryTheme } from '@happiness/api-contract';

export const LIMITS = { minW: 8, maxW: 32, minH: 8, maxH: 24, walls: 300, frames: 40 } as const;
export const FACES: GalleryFace[] = ['down', 'left', 'right', 'up'];
export const FACE_D: Record<GalleryFace, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const THEMES: GalleryTheme[] = ['wood', 'stone', 'mint', 'night'];
export const DEFAULT_AVATAR: GalleryAvatar = { hair: 0, hairColor: 0, skin: 1, outfit: 0, outfitColor: 0 };
export const AVATAR_COUNTS: Record<keyof GalleryAvatar, number> = { hair: 6, hairColor: 8, skin: 5, outfit: 5, outfitColor: 8 };

/** 꾸미기에서 고르는 방 크기 */
export const ROOM_SIZES = [
  { id: 'S', label: '작은 방', w: 11, h: 9 },
  { id: 'M', label: '중간 방', w: 15, h: 11 },
  { id: 'L', label: '큰 방', w: 21, h: 13 },
] as const;

export const key = (x: number, y: number) => `${x},${y}`;

export function wallSet(layout: Pick<GalleryLayout, 'walls'>): Set<string> {
  return new Set(layout.walls.map(w => key(w.x, w.y)));
}

export function inGrid(layout: Pick<GalleryLayout, 'grid'>, x: number, y: number) {
  return x >= 0 && y >= 0 && x < layout.grid.w && y < layout.grid.h;
}

/** 액자 앞 관람 자리 */
export function standOf(f: Pick<GalleryFrame, 'x' | 'y' | 'face'>): GalleryPoint {
  const [dx, dy] = FACE_D[f.face];
  return { x: f.x + dx, y: f.y + dy };
}

export function walkable(layout: GalleryLayout, walls: Set<string>, x: number, y: number) {
  return inGrid(layout, x, y) && !walls.has(key(x, y));
}

/** 격자 길찾기(상하좌우, 너비 우선). 시작 칸은 빼고 목적지까지. 못 가면 null, 같은 칸이면 [] */
export function findPath(layout: GalleryLayout, from: GalleryPoint, to: GalleryPoint, walls = wallSet(layout)): GalleryPoint[] | null {
  if (!walkable(layout, walls, to.x, to.y)) return null;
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
      if (prev.has(k) || !walkable(layout, walls, nx, ny)) continue;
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
  return layout.frames.findIndex(f => {
    const s = standOf(f);
    return s.x === pos.x && s.y === pos.y;
  });
}

/** 벽 칸을 누르면 그 벽의 액자 관람 자리로 — 액자가 없으면 null */
export function frameOnWall(layout: GalleryLayout, x: number, y: number): number {
  return layout.frames.findIndex(f => f.x === x && f.y === y);
}

/** 가장자리 벽만 있는 빈 방 */
export function emptyRoom(w: number, h: number, theme: GalleryTheme = 'wood'): GalleryLayout {
  const walls: GalleryPoint[] = [];
  for (let x = 0; x < w; x += 1) {
    walls.push({ x, y: 0 });
    walls.push({ x, y: h - 1 });
  }
  for (let y = 1; y < h - 1; y += 1) {
    walls.push({ x: 0, y });
    walls.push({ x: w - 1, y });
  }
  return { version: 1, grid: { w, h }, theme, walls, frames: [], spawn: { x: Math.floor(w / 2), y: h - 2 } };
}

/** 방 크기를 바꾼다 — 가장자리 벽을 새로 두르고, 방 밖·새 가장자리와 겹치는 것은 버린다 */
export function resizeRoom(layout: GalleryLayout, w: number, h: number): GalleryLayout {
  const base = emptyRoom(w, h, layout.theme ?? 'wood');
  const border = wallSet(base);
  const inner = (p: GalleryPoint) => p.x > 0 && p.y > 0 && p.x < w - 1 && p.y < h - 1;
  const walls = [...base.walls, ...layout.walls.filter(p => inner(p) && !border.has(key(p.x, p.y)))];
  const next: GalleryLayout = { ...base, walls, frames: [] };
  const ws = wallSet(next);
  next.frames = layout.frames.filter(f => inGrid(next, f.x, f.y) && ws.has(key(f.x, f.y)) && (() => {
    const s = standOf(f);
    return walkable(next, ws, s.x, s.y);
  })());
  next.spawn = walkable(next, ws, layout.spawn.x, layout.spawn.y) ? layout.spawn : base.spawn;
  return next;
}

/** 벽 칸에 액자를 걸 방향 — 아래(앞쪽)부터, 앞 칸이 빈 칸이고 같은 방향 액자가 없을 때 */
export function autoFace(layout: GalleryLayout, x: number, y: number, walls = wallSet(layout)): GalleryFace | null {
  if (!walls.has(key(x, y))) return null;
  for (const face of FACES) {
    const s = standOf({ x, y, face });
    if (!walkable(layout, walls, s.x, s.y)) continue;
    if (layout.frames.some(f => f.x === x && f.y === y && f.face === face)) continue;
    return face;
  }
  return null;
}

/** 시작 자리에서 걸어서 닿는 액자 — 꾸미기에서 "닿지 않는 액자" 안내용 */
export function unreachableFrames(layout: GalleryLayout): number[] {
  const walls = wallSet(layout);
  const seen = new Set<string>([key(layout.spawn.x, layout.spawn.y)]);
  const queue: GalleryPoint[] = [layout.spawn];
  for (let i = 0; i < queue.length; i += 1) {
    const p = queue[i];
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const n = { x: p.x + dx, y: p.y + dy };
      const k = key(n.x, n.y);
      if (seen.has(k) || !walkable(layout, walls, n.x, n.y)) continue;
      seen.add(k);
      queue.push(n);
    }
  }
  return layout.frames.map((f, i) => [f, i] as const).filter(([f]) => {
    const s = standOf(f);
    return !seen.has(key(s.x, s.y));
  }).map(([, i]) => i);
}

/** 저장 전 검사 — 서버와 같은 규칙. 문제 없으면 null */
export function layoutProblem(layout: GalleryLayout): string | null {
  const { w, h } = layout.grid;
  if (w < LIMITS.minW || w > LIMITS.maxW || h < LIMITS.minH || h > LIMITS.maxH) return '방 크기는 가로 8~32칸, 세로 8~24칸이에요.';
  const walls = wallSet(layout);
  if (walls.size > LIMITS.walls) return '벽은 300칸까지 놓을 수 있어요.';
  if (!walkable(layout, walls, layout.spawn.x, layout.spawn.y)) return '시작 자리는 벽이 아닌 칸이어야 해요.';
  if (layout.frames.length > LIMITS.frames) return '액자는 40개까지 걸 수 있어요.';
  const seen = new Set<string>();
  for (const f of layout.frames) {
    if (!walls.has(key(f.x, f.y))) return '액자는 벽에만 걸 수 있어요.';
    const s = standOf(f);
    if (!walkable(layout, walls, s.x, s.y)) return '액자 앞에 설 자리가 있어야 해요.';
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

/** 방 크기에 맞는 확대 — 다 보이면 그 배율(최대 3), 안 보이면 1(카메라가 따라감). 0.5 단위 */
export function fitZoom(viewW: number, viewH: number, gridW: number, gridH: number, tile: number) {
  const z = Math.min(viewW / (gridW * tile), viewH / (gridH * tile));
  return Math.max(1, Math.min(3, Math.floor(z * 2) / 2));
}

/** 해피가 설 칸 — 시작 자리 옆 빈 칸(액자 관람 자리는 피한다). 없으면 null */
export function npcSpot(layout: GalleryLayout): GalleryPoint | null {
  const walls = wallSet(layout);
  const stands = new Set(layout.frames.map(f => { const s = standOf(f); return key(s.x, s.y); }));
  const { x, y } = layout.spawn;
  for (const [dx, dy] of [[1, 0], [-1, 0], [1, -1], [-1, -1], [0, -1]]) {
    const p = { x: x + dx, y: y + dy };
    if (walkable(layout, walls, p.x, p.y) && !stands.has(key(p.x, p.y))) return p;
  }
  return null;
}

// ── 꾸미기 편집 — 바뀌지 않으면 null, 막히면 { error }(화면에 그대로 보여 줄 문구) ──
export type EditResult = { layout: GalleryLayout } | { error: string } | null;

const same = (a: GalleryPoint, x: number, y: number) => a.x === x && a.y === y;

export function placeWall(layout: GalleryLayout, x: number, y: number): EditResult {
  if (!inGrid(layout, x, y)) return null;
  const walls = wallSet(layout);
  if (walls.has(key(x, y))) return null;
  if (same(layout.spawn, x, y)) return { error: '시작 자리에는 벽을 놓을 수 없어요.' };
  if (layout.frames.some(f => same(standOf(f), x, y))) return { error: '액자 앞자리는 비워 둬야 해요.' };
  if (walls.size >= LIMITS.walls) return { error: '벽 조각을 다 썼어요(300칸).' };
  return { layout: { ...layout, walls: [...layout.walls, { x, y }] } };
}

/** 지우기 — 액자가 걸린 벽은 액자만 먼저 뗀다(한 번 더 누르면 벽) */
export function eraseAt(layout: GalleryLayout, x: number, y: number): EditResult {
  if (layout.frames.some(f => same(f, x, y))) {
    return { layout: { ...layout, frames: layout.frames.filter(f => !same(f, x, y)) } };
  }
  if (!wallSet(layout).has(key(x, y))) return null;
  return { layout: { ...layout, walls: layout.walls.filter(w => !same(w, x, y)) } };
}

export function setSpawn(layout: GalleryLayout, x: number, y: number): EditResult {
  if (!walkable(layout, wallSet(layout), x, y)) return { error: '시작 자리는 벽이 아닌 칸이어야 해요.' };
  if (same(layout.spawn, x, y)) return null;
  return { layout: { ...layout, spawn: { x, y } } };
}

/** 벽 칸에 액자 걸기 — 방향은 앞에 설 자리가 있는 쪽으로 자동 */
export function hangFrame(layout: GalleryLayout, x: number, y: number, photoId: number): EditResult {
  const walls = wallSet(layout);
  if (!walls.has(key(x, y))) return { error: '액자는 벽에만 걸 수 있어요.' };
  if (layout.frames.length >= LIMITS.frames) return { error: '액자는 40개까지 걸 수 있어요.' };
  const face = autoFace(layout, x, y, walls);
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
  if (frames) return `${pos} · 액자 ${frames}개가 걸린 벽`;
  if (wallSet(layout).has(key(x, y))) return `${pos} · 벽`;
  return `${pos} · 빈 칸`;
}
