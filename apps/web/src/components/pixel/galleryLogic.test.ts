import { beforeEach, describe, expect, it } from 'vitest';
import type { GalleryLayout } from '@happiness/api-contract';
import {
  autoFace, describeCell, emptyRoom, eraseAt, findPath, fitZoom, frameAt, frameOnWall, hangFrame, layoutProblem,
  npcSpot, placeWall, readStamps, removeFrame, replaceFramePhoto, resizeRoom, setSpawn, standOf, unreachableFrames, writeStamps,
} from './galleryLogic';

const room = (): GalleryLayout => emptyRoom(11, 9);
const ok = (r: ReturnType<typeof placeWall>): GalleryLayout => {
  if (!r || 'error' in r) throw new Error(`편집 실패: ${JSON.stringify(r)}`);
  return r.layout;
};

describe('emptyRoom', () => {
  it('가장자리만 벽, 시작 자리는 아래 가운데', () => {
    const l = room();
    expect(l.walls).toHaveLength(11 * 2 + 7 * 2);
    expect(l.spawn).toEqual({ x: 5, y: 7 });
    expect(layoutProblem(l)).toBeNull();
  });
});

describe('findPath', () => {
  it('빈 방은 맨해튼 거리만큼', () => {
    const l = room();
    expect(findPath(l, { x: 1, y: 1 }, { x: 4, y: 3 })).toHaveLength(5);
  });
  it('같은 칸은 빈 배열, 벽이나 막힌 곳은 null', () => {
    const l = room();
    expect(findPath(l, { x: 2, y: 2 }, { x: 2, y: 2 })).toEqual([]);
    expect(findPath(l, { x: 2, y: 2 }, { x: 0, y: 0 })).toBeNull();
    // 세로 벽으로 방을 두 쪽으로 나누면 못 간다
    let cut = l;
    for (let y = 1; y < 8; y += 1) cut = ok(placeWall(cut, 3, y));
    expect(findPath(cut, { x: 1, y: 1 }, { x: 5, y: 5 })).toBeNull();
  });
  it('벽을 돌아서 간다', () => {
    let l = room();
    for (let y = 1; y < 7; y += 1) l = ok(placeWall(l, 3, y));
    const p = findPath(l, { x: 1, y: 1 }, { x: 5, y: 1 });
    expect(p).not.toBeNull();
    expect(p!.at(-1)).toEqual({ x: 5, y: 1 });
    expect(p!.every(s => !(s.x === 3 && s.y < 7))).toBe(true);
  });
});

describe('액자', () => {
  it('위쪽 가장자리 벽에 걸면 아래(방 안)를 본다', () => {
    const l = ok(hangFrame(room(), 4, 0, 10));
    expect(l.frames[0]).toEqual({ x: 4, y: 0, face: 'down', photoId: 10 });
    expect(standOf(l.frames[0])).toEqual({ x: 4, y: 1 });
    expect(frameAt(l, { x: 4, y: 1 })).toBe(0);
    expect(frameOnWall(l, 4, 0)).toBe(0);
  });
  it('왼쪽 벽은 오른쪽을 본다', () => {
    expect(autoFace(room(), 0, 4)).toBe('right');
  });
  it('벽이 아니거나 앞자리가 없으면 막는다', () => {
    expect(hangFrame(room(), 4, 4, 1)).toEqual({ error: '액자는 벽에만 걸 수 있어요.' });
    // 모서리 벽은 앞쪽 칸이 모두 벽이거나 격자 밖
    expect(hangFrame(room(), 0, 0, 1)).toMatchObject({ error: expect.stringContaining('앞에 설 자리') });
  });
  it('40개까지', () => {
    let l = room();
    l = { ...l, frames: Array.from({ length: 40 }, (_, i) => ({ x: 1 + (i % 9), y: 0, face: 'down' as const, photoId: i + 1 })) };
    expect(hangFrame(l, 0, 4, 99)).toEqual({ error: '액자는 40개까지 걸 수 있어요.' });
  });
  it('사진 바꾸기·떼기', () => {
    const l = ok(hangFrame(room(), 4, 0, 10));
    expect(replaceFramePhoto(l, 0, 20).frames[0].photoId).toBe(20);
    expect(removeFrame(l, 0).frames).toHaveLength(0);
  });
});

describe('편집 도구', () => {
  it('시작 자리·액자 앞자리에는 벽을 못 놓는다', () => {
    const l = ok(hangFrame(room(), 4, 0, 1));
    expect(placeWall(l, 5, 7)).toEqual({ error: '시작 자리에는 벽을 놓을 수 없어요.' });
    expect(placeWall(l, 4, 1)).toEqual({ error: '액자 앞자리는 비워 둬야 해요.' });
    expect(placeWall(l, 0, 0)).toBeNull();   // 이미 벽
  });
  it('지우기는 액자부터, 다음에 벽', () => {
    const l = ok(hangFrame(room(), 4, 0, 1));
    const a = ok(eraseAt(l, 4, 0));
    expect(a.frames).toHaveLength(0);
    expect(a.walls).toHaveLength(l.walls.length);
    const b = ok(eraseAt(a, 4, 0));
    expect(b.walls).toHaveLength(l.walls.length - 1);
    expect(eraseAt(b, 4, 4)).toBeNull();
  });
  it('시작 자리는 빈 칸에만', () => {
    expect(setSpawn(room(), 0, 0)).toEqual({ error: '시작 자리는 벽이 아닌 칸이어야 해요.' });
    expect(ok(setSpawn(room(), 2, 2)).spawn).toEqual({ x: 2, y: 2 });
  });
  it('칸 설명', () => {
    const l = ok(hangFrame(room(), 4, 0, 1));
    expect(describeCell(l, 4, 0)).toBe('가로 5, 세로 1 · 액자 1개가 걸린 벽');
    expect(describeCell(l, 5, 7)).toBe('가로 6, 세로 8 · 시작 자리');
    expect(describeCell(l, 2, 2)).toBe('가로 3, 세로 3 · 빈 칸');
  });
});

describe('검사', () => {
  it('닿지 않는 액자를 찾는다', () => {
    let l = ok(hangFrame(room(), 0, 2, 1));   // 왼쪽 벽, 관람 자리 (1,2)
    expect(unreachableFrames(l)).toEqual([]);
    for (let y = 1; y < 8; y += 1) l = ok(placeWall(l, 3, y));
    expect(unreachableFrames(l)).toEqual([0]);
  });
  it('서버와 같은 문구로 막는다', () => {
    const l = room();
    expect(layoutProblem({ ...l, grid: { w: 7, h: 9 } })).toContain('방 크기');
    expect(layoutProblem({ ...l, frames: [{ x: 4, y: 4, face: 'down', photoId: 1 }] })).toBe('액자는 벽에만 걸 수 있어요.');
    expect(layoutProblem({ ...l, frames: [{ x: 4, y: 0, face: 'down', photoId: 1 }, { x: 4, y: 0, face: 'down', photoId: 2 }] })).toBe('같은 자리에 액자를 두 번 걸 수 없어요.');
  });
  it('방 크기를 줄이면 밖의 액자는 떼고 시작 자리는 지킨다', () => {
    let l = emptyRoom(21, 13);
    l = ok(hangFrame(l, 18, 0, 1));
    l = ok(hangFrame(l, 4, 0, 2));
    const small = resizeRoom(l, 11, 9);
    expect(small.grid).toEqual({ w: 11, h: 9 });
    expect(small.frames.map(f => f.photoId)).toEqual([2]);
    expect(layoutProblem(small)).toBeNull();
  });
});

describe('해피 자리·확대·도장', () => {
  beforeEach(() => localStorage.clear());
  it('해피는 시작 자리 옆 빈 칸', () => {
    expect(npcSpot(room())).toEqual({ x: 6, y: 7 });
  });
  it('확대는 1~3, 0.5 단위', () => {
    expect(fitZoom(390, 600, 11, 9, 32)).toBe(1);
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
