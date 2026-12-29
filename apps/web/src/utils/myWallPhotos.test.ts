import { expect, test } from 'vitest';
import { hungWords, MOST_MINE } from './myWallPhotos';

test('다 걸었으면 까닭을 붙이지 않는다', () => {
  expect(hungWords(3, 3, 3)).toBe('내 사진을 걸었어요. 이 화면에만 있고 서버에 올리지 않아요.');
  expect(hungWords(MOST_MINE, MOST_MINE, MOST_MINE)).not.toContain('까지');
});

test('다 걸지 못했으면 까닭을 알린다', () => {
  expect(hungWords(3, 2, 3)).toContain('1장은 열 수 없어서 뺐어요');
  expect(hungWords(MOST_MINE, MOST_MINE, 10)).toContain(`${MOST_MINE}장까지 걸 수 있어요`); // 열 장을 골랐다
  expect(hungWords(4, 4, 8)).toContain(`${MOST_MINE}장까지 걸 수 있어요`); // 넉 장이 걸린 벽에 넉 장 더
});
