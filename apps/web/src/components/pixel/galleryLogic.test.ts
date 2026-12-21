import { beforeEach, describe, expect, it } from 'vitest';
import type { GalleryLayout, GalleryPartition } from '@happiness/api-contract';
import {
  AVATAR_COUNTS, DEFAULT_AVATAR, HALLS, addPartition, autoFace, describeCell, ensureHall, eraseAt, findPath, fitZoom, frameAt, frameOnWall, hallLayout, hallWalls,
  hangFrame, isDoor, layoutProblem, movePartition, npcSpot, partTiles, partitionAt, readAvatar, readStamps, removeFrame, removePartition, replaceFramePhoto,
  rotatePartition, setSpawn, slidePartition, solidSet, standOf, unreachableFrames, visibleWalls, writeStamps,
  dragDirs, nextInTour, stepZoom, tourOrder,
  ART_COUNT, artOf, defaultFrames, isPhotoFrame, photoFrameCount, starterLayout,
} from './galleryLogic';
import { FUR_COLORS, FUR_NAMES, KIND_NAMES } from './pixelArt';

const hall = (): GalleryLayout => hallLayout('hall2');
const ok = (r: ReturnType<typeof addPartition>): GalleryLayout => {
  if (!r || 'error' in r) throw new Error(`편집 실패: ${JSON.stringify(r)}`);
  return r.layout;
};
const withParts = (l: GalleryLayout, partitions: GalleryPartition[]): GalleryLayout => ({ ...l, partitions });

describe('전시장 틀', () => {
  it('평면도 격자(한 칸 1.25m) — 1관 26×30·가벽 14, 2관 26×18·가벽 8', () => {
    expect(HALLS.hall1).toMatchObject({ w: 26, h: 30, partitions: 14, area: 837 });
    expect(HALLS.hall2).toMatchObject({ w: 26, h: 18, partitions: 8, area: 492 });
    // 벽 칸 수 — 서버(pixel_gallery.rs hall_walls 테스트)와 같은 숫자
    expect(hallWalls('hall1')).toHaveLength(278);
    expect(hallWalls('hall2')).toHaveLength(173);
    // 바닥 넓이가 실제 넓이의 90% 이상(벽 두께만큼 줄어든다)
    for (const h of Object.values(HALLS)) {
      const m2 = (h.w * h.h - hallWalls(h.id).length) * 1.25 * 1.25;
      expect(m2 / h.area).toBeGreaterThan(0.9);
      expect(m2 / h.area).toBeLessThan(1);
    }
  });
  it('2관은 ㄱ자 — 왼쪽 아래는 바깥, 기둥·고정 벽은 벽, 출입문에는 액자를 못 건다', () => {
    const l = hall();
    const walls = solidSet(l);
    expect(walls.has('4,12')).toBe(true);    // 왼쪽 아래 빈 자리
    expect(walls.has('12,9')).toBe(true);    // 기둥
    expect(walls.has('17,11')).toBe(true);   // ㄱ자 고정 벽
    expect(walls.has('12,10')).toBe(false);
    HALLS.hall2.door.forEach(d => { expect(walls.has(`${d.x},${d.y}`)).toBe(true); expect(isDoor(l, d.x, d.y)).toBe(true); });
    expect(hangFrame(l, 14, 15, 1)).toEqual({ error: '출입문에는 액자를 걸 수 없어요.' });
    expect(layoutProblem({ ...l, frames: [{ x: 14, y: 15, face: 'up', photoId: 1 }] })).toBe('출입문에는 액자를 걸 수 없어요.');
    expect(ok(hangFrame(l, 17, 11, 1)).frames[0]).toMatchObject({ x: 17, y: 11 });   // 고정 벽에는 건다
    expect(l.spawn).toEqual({ x: 14, y: 14 });
    expect(layoutProblem(l)).toBeNull();
  });
  it('모든 바닥은 시작 자리에서 걸어갈 수 있고, 그릴 벽은 바닥과 맞닿은 칸만', () => {
    for (const room of ['hall1', 'hall2'] as const) {
      const l = hallLayout(room);
      const walls = solidSet(l);
      let floor = 0;
      for (let y = 0; y < l.grid.h; y += 1) {
        for (let x = 0; x < l.grid.w; x += 1) {
          if (walls.has(`${x},${y}`)) continue;
          floor += 1;
          expect(findPath(l, l.spawn, { x, y }), `${room} ${x},${y}`).not.toBeNull();
        }
      }
      expect(floor).toBe(l.grid.w * l.grid.h - l.walls.length);
      const shown = visibleWalls(l);
      expect(shown.length).toBeLessThan(l.walls.length);
      HALLS[room].door.forEach(d => expect(shown.some(p => p.x === d.x && p.y === d.y)).toBe(true));
    }
    expect(visibleWalls(hall()).some(p => p.x === 4 && p.y === 12)).toBe(false);
    expect(describeCell(hall(), 4, 12)).toBe('가로 5, 세로 13 · 전시장 바깥');
    expect(describeCell(hall(), 14, 2)).toBe('가로 15, 세로 3 · 출입문');
  });
  it('예전 자유 방(room 없음)은 새 전시장 1로, 벽은 틀로 다시 맞춘다', () => {
    const old = { version: 1 as const, grid: { w: 11, h: 9 }, theme: 'mint' as const, walls: [], frames: [], spawn: { x: 5, y: 7 } };
    const e = ensureHall(old);
    expect(e.room).toBe('hall1');
    expect(e.theme).toBe('mint');
    expect(ensureHall(null).room).toBe('hall1');
    const tampered = { ...hall(), walls: [{ x: 5, y: 5 }] };
    expect(ensureHall(tampered).walls).toHaveLength(hall().walls.length);
  });
});

describe('가벽 놓기', () => {
  it('빈 바닥에 가로 두 칸, 오른쪽이 막히면 왼쪽으로', () => {
    const l = ok(addPartition(hall(), 5, 5));
    expect(l.partitions).toEqual([{ x: 5, y: 5, dir: 'h' }]);
    expect(partTiles(l.partitions![0])).toEqual([{ x: 5, y: 5 }, { x: 6, y: 5 }]);
    const edge = ok(addPartition(hall(), 24, 5));   // 오른쪽은 벽
    expect(edge.partitions).toEqual([{ x: 23, y: 5, dir: 'h' }]);
  });
  it('양옆이 막히면 세로로', () => {
    const l = withParts(hall(), [{ x: 3, y: 5, dir: 'h' }, { x: 6, y: 5, dir: 'h' }]);
    const r = ok(addPartition(l, 5, 5));
    expect(r.partitions!.at(-1)).toEqual({ x: 5, y: 5, dir: 'v' });
  });
  it('벽·가벽 위는 그대로, 시작 자리는 비켜 놓는다', () => {
    expect(addPartition(hall(), 0, 0)).toBeNull();
    const l = ok(addPartition(hall(), 5, 5));
    expect(addPartition(l, 5, 5)).toBeNull();
    const s = ok(addPartition(hall(), 13, 14));   // 오른쪽 칸이 시작 자리 → 왼쪽으로
    expect(s.partitions).toEqual([{ x: 12, y: 14, dir: 'h' }]);
  });
  it('전시장별 개수까지', () => {
    let l = hall();
    for (let i = 0; i < 8; i += 1) l = ok(addPartition(l, 2 + (i % 4) * 4, 3 + Math.floor(i / 4) * 4));
    expect(l.partitions).toHaveLength(8);
    expect(addPartition(l, 10, 14)).toEqual({ error: '가벽을 다 썼어요(8개). 있는 가벽을 옮겨 보세요.' });
  });
  it('액자 앞자리를 막는 곳에는 못 놓는다', () => {
    const l = ok(hangFrame(hall(), 5, 0, 1));   // 위 벽 액자, 앞자리 (5,1)
    expect(addPartition(l, 5, 1)).toEqual({ error: '여기 두면 액자 앞자리를 막아요.' });
  });
});

describe('가벽 밀기·끌기·돌리기', () => {
  const one = () => withParts(hall(), [{ x: 5, y: 5, dir: 'h' }]);
  it('한 칸 밀면 걸린 액자도 같이 간다', () => {
    const l = ok(hangFrame(one(), 6, 5, 7));
    expect(l.frames[0]).toMatchObject({ x: 6, y: 5, face: 'down' });
    const m = ok(movePartition(l, 0, 0, 2));
    expect(m.partitions).toEqual([{ x: 5, y: 7, dir: 'h' }]);
    expect(m.frames[0]).toMatchObject({ x: 6, y: 7, face: 'down' });
  });
  it('벽·다른 가벽·시작 자리·남의 액자 앞에서 막힌다', () => {
    expect(movePartition(withParts(hall(), [{ x: 1, y: 5, dir: 'h' }]), 0, -1, 0)).toEqual({ error: '벽에 닿았어요.' });
    const two = withParts(hall(), [{ x: 5, y: 5, dir: 'h' }, { x: 7, y: 5, dir: 'h' }]);
    expect(movePartition(two, 0, 1, 0)).toEqual({ error: '다른 가벽에 닿았어요.' });
    expect(movePartition(withParts(hall(), [{ x: 13, y: 13, dir: 'h' }]), 0, 0, 1)).toEqual({ error: '시작 자리는 비워 둬야 해요.' });
    const framed = ok(hangFrame(one(), 4, 0, 1));   // 앞자리 (4,1)
    expect(movePartition(withParts(framed, [{ x: 4, y: 3, dir: 'v' }]), 0, 0, -2)).toEqual({ error: '액자 앞자리를 막아요.' });
  });
  it('끌면 한 칸씩 미끄러지다 막히기 바로 앞에서 멈춘다', () => {
    const l = withParts(hall(), [{ x: 5, y: 5, dir: 'h' }, { x: 12, y: 5, dir: 'h' }]);
    const r = ok(slidePartition(l, 0, 15, 5));
    expect(r.partitions![0]).toEqual({ x: 10, y: 5, dir: 'h' });   // (12,5)에 닿기 전
    const d = ok(slidePartition(l, 0, 8, 8));   // 대각선 목표도 간다
    expect(d.partitions![0]).toEqual({ x: 8, y: 8, dir: 'h' });
    const wall = ok(slidePartition(l, 0, 5, 12));   // 아래는 전시장 바깥 — 벽 앞에서 멈춘다
    expect(wall.partitions![0]).toEqual({ x: 5, y: 8, dir: 'h' });
    expect(slidePartition(l, 0, 5, 5)).toBeNull();
    expect(slidePartition(withParts(hall(), [{ x: 1, y: 5, dir: 'h' }]), 0, 0, 5)).toEqual({ error: '벽에 닿았어요.' });
  });
  it('돌리기는 가로↔세로, 두 번이면 제자리(액자 방향도)', () => {
    const l = ok(hangFrame(one(), 6, 5, 7));   // 둘째 칸, 아래를 봄
    const v = ok(rotatePartition(l, 0));
    expect(v.partitions).toEqual([{ x: 5, y: 5, dir: 'v' }]);
    expect(v.frames[0]).toMatchObject({ x: 5, y: 6, face: 'left' });
    const back = ok(rotatePartition(v, 0));
    expect(back.partitions).toEqual(l.partitions);
    expect(back.frames).toEqual(l.frames);
  });
  it('첫 칸 축이 막히면 둘째 칸 축으로', () => {
    const l = withParts(hall(), [{ x: 5, y: 7, dir: 'h' }]);   // 아래가 (5,8) — 비어 있음
    const blocked = withParts(hall(), [{ x: 5, y: 7, dir: 'h' }, { x: 5, y: 8, dir: 'h' }]);
    expect(ok(rotatePartition(l, 0)).partitions![0]).toEqual({ x: 5, y: 7, dir: 'v' });
    expect(ok(rotatePartition(blocked, 0)).partitions![0]).toEqual({ x: 6, y: 6, dir: 'v' });
  });
  it('빼면 걸린 액자도 뗀다, 지우기는 액자부터·기본 벽은 못 지운다', () => {
    const l = ok(hangFrame(one(), 5, 5, 7));
    expect(removePartition(l, 0)).toMatchObject({ partitions: [], frames: [] });
    const a = ok(eraseAt(l, 5, 5));
    expect(a.frames).toHaveLength(0);
    expect(a.partitions).toHaveLength(1);
    expect(ok(eraseAt(a, 6, 5)).partitions).toHaveLength(0);
    expect(eraseAt(l, 0, 3)).toEqual({ error: '전시장 기본 벽은 그대로 둬요. 가벽만 뺄 수 있어요.' });
    expect(eraseAt(l, 9, 9)).toBeNull();
  });
});

describe('길찾기·액자', () => {
  it('가벽을 돌아서 간다', () => {
    const l = withParts(hall(), [{ x: 3, y: 1, dir: 'v' }, { x: 3, y: 3, dir: 'v' }]);
    expect(findPath(l, { x: 1, y: 1 }, { x: 5, y: 1 })!.every(s => !(s.x === 3 && s.y < 5))).toBe(true);
    expect(findPath(l, { x: 2, y: 2 }, { x: 3, y: 2 })).toBeNull();
  });
  it('가벽에는 양면으로 건다', () => {
    let l = withParts(hall(), [{ x: 5, y: 5, dir: 'h' }]);
    l = ok(hangFrame(l, 5, 5, 1));
    l = ok(hangFrame(l, 5, 5, 2));
    expect(l.frames.map(f => f.face)).toEqual(['down', 'left']);
    expect(autoFace(l, 5, 5)).toBe('up');
    expect(frameOnWall(l, 5, 5)).toBe(0);
    expect(frameAt(l, standOf(l.frames[1]))).toBe(1);
  });
  it('기본 벽 액자 — 위 벽은 아래를 본다, 모서리·바닥은 막는다', () => {
    const l = ok(hangFrame(hall(), 4, 0, 10));
    expect(l.frames[0]).toEqual({ x: 4, y: 0, face: 'down', photoId: 10 });
    expect(hangFrame(hall(), 4, 4, 1)).toEqual({ error: '액자는 벽이나 가벽에만 걸 수 있어요.' });
    expect(hangFrame(hall(), 0, 0, 1)).toMatchObject({ error: expect.stringContaining('앞에 설 자리') });
    expect(replaceFramePhoto(l, 0, 20).frames[0].photoId).toBe(20);
    expect(removeFrame(l, 0).frames).toHaveLength(0);
  });
  it('40개까지', () => {
    const l = { ...hall(), frames: Array.from({ length: 40 }, (_, i) => ({ x: 1 + (i % 12), y: 0, face: 'down' as const, photoId: i + 1 })) };
    expect(hangFrame(l, 0, 4, 99)).toEqual({ error: '액자는 40개까지 걸 수 있어요.' });
  });
});

describe('검사', () => {
  it('가벽으로 막힌 칸 안의 액자를 찾는다', () => {
    const l = ok(hangFrame(hall(), 0, 2, 1));   // 왼쪽 벽, 관람 자리 (1,2)
    expect(unreachableFrames(l)).toEqual([]);
    // (1,1)~(1,3) 주머니: 오른쪽 (2,1)~(2,4) 세로 두 개, 아래 (1,4)(1,5) 세로
    const open = withParts(l, [{ x: 2, y: 1, dir: 'v' }, { x: 2, y: 3, dir: 'v' }]);
    expect(unreachableFrames(open)).toEqual([]);
    expect(unreachableFrames(withParts(l, [...open.partitions!, { x: 1, y: 4, dir: 'v' }]))).toEqual([0]);
  });
  it('서버와 같은 문구로 막는다', () => {
    const l = hall();
    expect(layoutProblem({ ...l, room: undefined })).toBe('전시장을 골라 주세요.');
    expect(layoutProblem(withParts(l, Array.from({ length: 9 }, (_, i) => ({ x: 2 + i * 2, y: 3, dir: 'h' as const }))))).toBe('가벽은 8개까지 놓을 수 있어요.');
    expect(layoutProblem(withParts(l, [{ x: 5, y: 5, dir: 'h' }, { x: 6, y: 5, dir: 'v' }]))).toBe('다른 가벽에 닿았어요.');
    expect(layoutProblem({ ...l, frames: [{ x: 4, y: 4, face: 'down', photoId: 1 }] })).toBe('액자는 벽이나 가벽에만 걸 수 있어요.');
    expect(layoutProblem({ ...l, frames: [{ x: 4, y: 0, face: 'down', photoId: 1 }, { x: 4, y: 0, face: 'down', photoId: 2 }] })).toBe('같은 자리에 액자를 두 번 걸 수 없어요.');
  });
  it('시작 자리·칸 설명', () => {
    expect(setSpawn(hall(), 0, 0)).toEqual({ error: '시작 자리는 벽이 아닌 칸이어야 해요.' });
    const l = ok(hangFrame(withParts(hall(), [{ x: 5, y: 5, dir: 'h' }]), 6, 5, 1));
    expect(setSpawn(l, 5, 5)).toEqual({ error: '시작 자리는 벽이 아닌 칸이어야 해요.' });
    expect(ok(setSpawn(l, 2, 2)).spawn).toEqual({ x: 2, y: 2 });
    expect(describeCell(l, 6, 5)).toBe('가로 7, 세로 6 · 가벽 1 · 액자 1개');
    expect(describeCell(l, 5, 0)).toBe('가로 6, 세로 1 · 벽');
    expect(describeCell(l, 14, 14)).toBe('가로 15, 세로 15 · 시작 자리');
    expect(partitionAt(l, 6, 5)).toBe(0);
    expect(partitionAt(l, 7, 5)).toBe(-1);
  });
});

describe('해피 자리·확대·도장', () => {
  beforeEach(() => localStorage.clear());
  it('해피는 시작 자리 옆 빈 칸', () => {
    expect(npcSpot(hall())).toEqual({ x: 15, y: 14 });
  });
  it('확대는 1~3, 0.5 단위', () => {
    expect(fitZoom(390, 600, 24, 20, 32)).toBe(1);
    expect(fitZoom(1280, 800, 11, 9, 32)).toBe(2.5);
    expect(fitZoom(3000, 3000, 8, 8, 32)).toBe(3);
  });
  it('도장은 작가별로 이 기기에', () => {
    writeStamps('kim', [1, 2]);
    expect(readStamps('kim')).toEqual([1, 2]);
    expect(readStamps('lee')).toEqual([]);
    localStorage.setItem('pixel_stamps_bad', '{"x":1}');
    expect(readStamps('bad')).toEqual([]);
  });
});

describe('캐릭터 읽기', () => {
  it('빠진 칸은 기본값, 범위를 벗어난 값은 버린다', () => {
    expect(readAvatar(null)).toEqual(DEFAULT_AVATAR);
    expect(readAvatar({ hair: 2, skin: 0 })).toEqual({ ...DEFAULT_AVATAR, hair: 2, skin: 0 });
    expect(readAvatar({ kind: 12, fur: 7, outfitColor: 3 })).toEqual({ ...DEFAULT_AVATAR, kind: 12, fur: 7, outfitColor: 3 });
    expect(readAvatar({ kind: 13, fur: -1, hair: 1.5, skin: '2', extra: 1 })).toEqual(DEFAULT_AVATAR);
  });

  it('종류 수는 이름표 수와 같다', () => {
    expect(KIND_NAMES).toHaveLength(AVATAR_COUNTS.kind);
    expect(FUR_COLORS).toHaveLength(AVATAR_COUNTS.fur);
    expect(FUR_NAMES).toHaveLength(AVATAR_COUNTS.fur);
  });
});

describe('관람 편의', () => {
  it('끈 방향 — 덜 끌면 누르기, 더 많이 끈 축이 주 방향, 비스듬하면 보조 방향', () => {
    expect(dragDirs(5, 5)).toBeNull();
    expect(dragDirs(30, 2)).toEqual({ main: [1, 0], alt: null });
    expect(dragDirs(-30, 20)).toEqual({ main: [-1, 0], alt: [0, 1] });
    expect(dragDirs(4, -40)).toEqual({ main: [0, -1], alt: null });
    expect(dragDirs(-20, -30)).toEqual({ main: [0, -1], alt: [-1, 0] });
  });

  it('확대 단계 — 0.5배씩, 0.5~4배', () => {
    expect(stepZoom(1, 1)).toBe(1.5);
    expect(stepZoom(1.3, -1)).toBe(1);
    expect(stepZoom(0.5, -1)).toBe(0.5);
    expect(stepZoom(4, 1)).toBe(4);
    expect(stepZoom(1.74, 0)).toBe(1.5);
  });

  it('관람 순서 — 가까운 액자부터, 닿지 않는 액자는 뺀다', () => {
    const base = hall();
    const walls = base.walls.filter(w => base.walls.length && frameSpot(base, w.x, w.y));
    expect(walls.length).toBeGreaterThan(3);
    let l = base;
    for (const [i, w] of walls.slice(0, 4).entries()) l = ok(hangFrame(l, w.x, w.y, i + 1));
    const order = tourOrder(l);
    expect([...order].sort()).toEqual([0, 1, 2, 3]);
    // 첫 액자는 시작 자리에서 가장 가까운 액자
    const steps = (i: number) => findPath(l, l.spawn, standOf(l.frames[i]))?.length ?? Infinity;
    expect(steps(order[0])).toBe(Math.min(...[0, 1, 2, 3].map(steps)));
    expect(unreachableFrames(l)).toEqual([]);
  });

  it('다음 사진 — 순서대로 돌며 안 본 사진 먼저, 다 봤으면 그냥 다음', () => {
    const base = hall();
    const spots = base.walls.filter(w => frameSpot(base, w.x, w.y)).slice(0, 3);
    let l = base;
    for (const [i, w] of spots.entries()) l = ok(hangFrame(l, w.x, w.y, 10 + i));
    const order = tourOrder(l);
    expect(nextInTour(l, order, -1, new Set())).toBe(order[0]);
    expect(nextInTour(l, order, order[0], new Set())).toBe(order[1]);
    // 두 번째 사진을 이미 봤으면 건너뛴다
    expect(nextInTour(l, order, order[0], new Set([l.frames[order[1]].photoId]))).toBe(order[2]);
    // 다 봤으면 그냥 다음, 끝에서는 처음으로
    const all = new Set(l.frames.map(f => f.photoId));
    expect(nextInTour(l, order, order[2], all)).toBe(order[0]);
    // 액자가 없거나 하나뿐인데 그 앞에 서 있으면 갈 곳이 없다
    expect(nextInTour(base, [], -1, new Set())).toBe(-1);
    expect(nextInTour(l, [order[0]], order[0], new Set())).toBe(-1);
  });
});

/** 액자를 걸 수 있는 벽 칸인지(테스트용) */
function frameSpot(l: GalleryLayout, x: number, y: number) {
  const r = hangFrame(l, x, y, 1);
  return !!r && 'layout' in r;
}

describe('기본 그림 액자', () => {
  it('새 전시장에는 기본 그림이 걸려 있다 — 벽에, 출입문이 아닌 곳에, 앞자리가 있고 걸어서 닿는다', () => {
    for (const room of ['hall1', 'hall2'] as const) {
      const l = starterLayout(room);
      expect(l.frames.length).toBeGreaterThanOrEqual(8);
      expect(l.frames).toEqual(defaultFrames(room));
      expect(layoutProblem(l)).toBeNull();
      expect(unreachableFrames(l)).toEqual([]);
      const walls = new Set(l.walls.map(w => `${w.x},${w.y}`));
      l.frames.forEach((f) => {
        expect(f.photoId).toBe(0);
        expect(isPhotoFrame(f)).toBe(false);
        expect(walls.has(`${f.x},${f.y}`), `${room} ${f.x},${f.y} 벽`).toBe(true);
        expect(isDoor(l, f.x, f.y), `${room} ${f.x},${f.y} 출입문`).toBe(false);
        expect(findPath(l, l.spawn, standOf(f)), `${room} ${f.x},${f.y} 길`).not.toBeNull();
        expect(artOf(f)).toBeGreaterThanOrEqual(0);
        expect(artOf(f)).toBeLessThan(ART_COUNT);
      });
      // 앞자리가 겹치지 않는다 — 한 칸에 서면 액자 하나
      expect(new Set(l.frames.map(f => { const s = standOf(f); return `${s.x},${s.y}`; })).size).toBe(l.frames.length);
      // 그림이 한 가지로 몰리지 않는다
      expect(new Set(l.frames.map(artOf)).size).toBeGreaterThanOrEqual(3);
    }
    // 처음 꾸미는 사람은 기본 그림이 걸린 전시장 1에서 시작한다
    expect(ensureHall(null).frames).toEqual(defaultFrames('hall1'));
    // 이미 저장한(비운) 전시장은 그대로 둔다
    expect(ensureHall(hall()).frames).toEqual([]);
  });

  it('기본 그림은 사진 수·관람 순서에 들지 않고, 사진으로 바꾸면 든다', () => {
    const l = starterLayout('hall2');
    expect(photoFrameCount(l)).toBe(0);
    expect(tourOrder(l)).toEqual([]);
    const one = replaceFramePhoto(l, 2, 77);
    expect(photoFrameCount(one)).toBe(1);
    expect(tourOrder(one)).toEqual([2]);
    expect(one.frames).toHaveLength(l.frames.length);
    expect(describeCell(l, l.frames[0].x, l.frames[0].y)).toContain('기본 그림 액자가 걸린 벽');
    expect(describeCell(one, one.frames[2].x, one.frames[2].y)).not.toContain('기본 그림');
  });

  it('같은 앞자리에 기본 그림과 사진이 있으면 사진을 먼저 고른다', () => {
    // 위쪽 벽(5,0)의 기본 그림과, 그 앞 칸 건너 가벽(5,2)에 건 사진이 같은 칸(5,1)에서 보인다
    const base = withParts(hall(), [{ x: 5, y: 2, dir: 'h' }]);
    const l = { ...base, frames: [{ x: 5, y: 0, face: 'down' as const, photoId: 0 }, { x: 5, y: 2, face: 'up' as const, photoId: 9 }] };
    expect(layoutProblem(l)).toBeNull();
    expect(frameAt(l, { x: 5, y: 1 })).toBe(1);
    expect(frameAt({ ...l, frames: [l.frames[0]] }, { x: 5, y: 1 })).toBe(0);
  });
});
