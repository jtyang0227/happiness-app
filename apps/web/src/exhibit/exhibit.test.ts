import type { PortfolioResponse, SeriesResponse } from '@happiness/api-contract';
import { exhibitPath, parseOptions } from './options';
import { toPlaylist } from './playlist';
import { findPlayable } from './usePlayer';

const photo = (id: number, imageUrl = `https://x/${id}.jpg`) => ({ id, imageUrl, title: `p${id}` });
const portfolio = {
  member: { id: 7, name: '정태', profileName: 'jt', email: 'a@b.c' },
  photos: [photo(1), photo(1), photo(2, 'javascript:alert(1)'), photo(3)],
  series: [{ id: 5, title: '여름', photoCount: 2 }, { id: 6, title: '빈 작업', photoCount: 0 }],
} as unknown as PortfolioResponse;
const work = (memberId: number) => ({ id: 5, title: '여름', memberId, photos: [photo(9)] }) as unknown as SeriesResponse;

test('목록 — 겹친 사진·이상한 주소·빈 작업은 빼고 필요한 칸만 남긴다', () => {
  expect(toPlaylist(portfolio, null)).toEqual({
    profileName: 'jt', artist: '정태', work: null,
    works: [{ id: 5, title: '여름', photoCount: 2 }],
    photos: [{ id: 1, src: 'https://x/1.jpg', title: 'p1' }, { id: 3, src: 'https://x/3.jpg', title: 'p3' }],
  });
});

test('작업을 고르면 그 사진만, 남의 작업이면 null', () => {
  expect(toPlaylist(portfolio, work(7))?.photos.map((p) => p.id)).toEqual([9]);
  expect(toPlaylist(portfolio, work(8))).toBeNull();
});

test('주소 옵션 — 이상한 값은 기본값으로, 만든 주소는 다시 읽어도 같다', () => {
  expect(parseOptions({ sec: '0', work: '-1', fit: 'x' })).toEqual({ work: null, sec: 8, fit: 'contain', caption: false, start: false });
  const o = { work: 5, sec: 15, fit: 'cover' as const, caption: true };
  const url = new URL(exhibitPath('jt', o), 'https://x');
  expect(parseOptions(Object.fromEntries(url.searchParams))).toEqual({ ...o, start: true });
});

test('깨진 사진을 건너뛰고 한 바퀴 돈다', async () => {
  const list = [1, 2, 3].map((id) => ({ id, src: String(id), title: '' }));
  const ok = (...good: string[]) => async (src: string) => good.includes(src);
  expect(await findPlayable(list, 0, 1, ok('1', '3'))).toBe(2);
  expect(await findPlayable(list, 0, -1, ok('1', '2'))).toBe(1);
  expect(await findPlayable(list, 2, 1, ok('3'))).toBe(2);
  expect(await findPlayable(list, 0, 1, ok())).toBeNull();
});
