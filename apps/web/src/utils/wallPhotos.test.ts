import { existsSync } from 'node:fs';
import { basePhotos, pickWallPhotos, sceneAt } from './wallPhotos';

const photo = (id: number, memberId: number, imageRatio: string) => ({ id, memberId, imageRatio, imageUrl: `https://x/${id}.jpg`, title: `t${id}`, memberName: `m${memberId}` });

test('사진이 없으면 기본 그림을 건다', () => {
  expect(pickWallPhotos([], 1.8)).toEqual(basePhotos(1.8));
});

test('세로로 긴 벽에는 같은 장면을 세로로 그린 기본 그림을 건다', () => {
  const wide = basePhotos(1.8);
  const tall = basePhotos(0.46);
  expect(tall.map(p => p.title)).toEqual(wide.map(p => p.title));
  expect(new Set([...wide, ...tall].map(p => p.key)).size).toBe(wide.length * 2);
  [...wide, ...tall].forEach(p => expect(existsSync(`public${p.src}`), p.src).toBe(true));
});

test('3장보다 적으면 회원 사진 뒤에 기본 그림을 섞는다', () => {
  const list = pickWallPhotos([photo(1, 1, '3:2')], 1.8);
  expect(list[0].key).toBe('photo-1');
  expect(list).toHaveLength(1 + basePhotos(1.8).length);
});

test('가로 벽에는 가로 사진, 세로 벽에는 세로·정사각 사진을 건다', () => {
  const all = [photo(1, 1, '2:3'), photo(2, 1, '3:2'), photo(3, 2, '16:9'), photo(4, 3, '4:3'), photo(5, 2, '1:1'), photo(6, 3, '4:5')];
  expect(pickWallPhotos(all, 1.8).map(p => p.photo.id).sort()).toEqual([2, 3, 4]);
  expect(pickWallPhotos(all, 0.6).map(p => p.photo.id).sort()).toEqual([1, 5, 6]);
});

test('같은 작가의 사진이 이어지지 않게 돌아가며 건다', () => {
  const all = [photo(1, 1, '3:2'), photo(2, 1, '3:2'), photo(3, 2, '3:2'), photo(4, 3, '3:2')];
  expect(pickWallPhotos(all, 1.8).map(p => p.photo.id)).toEqual([1, 3, 4, 2]);
});

test('최대 12장, 주소 없는 사진은 뺀다', () => {
  const many = Array.from({ length: 30 }, (_, i) => photo(i + 1, i, '3:2'));
  expect(pickWallPhotos([{ id: 99 }, ...many], 1.8)).toHaveLength(12);
});

test('지금 시각에 어울리는 기본 그림이 먼저 걸리고, 밝고 어두운 차례는 그대로다', () => {
  expect([0, 4, 5, 8, 9, 11, 12, 13, 14, 15, 16, 18, 19, 22, 23].map(sceneAt)).toEqual(
    ['lake', 'lake', 'ridge', 'ridge', 'blossom', 'blossom', 'stairs', 'stairs', 'desert', 'desert', 'sea', 'sea', 'rain', 'rain', 'lake']);
  const names = basePhotos(1.8).map(p => p.key.replace('base-', ''));
  expect(names[0]).toBe(sceneAt(new Date().getHours()));
  const around = ['lake', 'desert', 'rain', 'blossom', 'ridge', 'sea', 'stairs'];
  expect(names).toHaveLength(around.length);
  names.forEach((name, i) => expect(around[(around.indexOf(names[0]) + i) % around.length]).toBe(name));
});
