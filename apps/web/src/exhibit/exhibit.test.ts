import type { PortfolioResponse, SeriesResponse } from '@happiness/api-contract';
import { exhibitPath, parseOptions, parseWorks } from './options';
import { dayKey, shuffleByDay } from './order';
import { INTRO, hangFrames, layFor, toFrames, toHangs } from './frames';
import { addPlayed, dayLabel, durationLabel, parseLog } from './log';
import { parseRatio, toPlaylist } from './playlist';
import { parsePlan, showAt } from './plan';
import { qrMatrix, qrPath } from './qr';
import { assetPaths } from './store';
import { findPlayable, turnAt } from './usePlayer';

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
  expect(parseOptions({ sec: '0', work: '-1', fit: 'x', order: 'x', move: 'yes', qr: '2' }))
    .toEqual({ works: [], sec: 8, fit: 'contain', caption: false, shuffle: false, move: false, qr: false, pair: false, intro: false, wall: 'dark', plan: [], sync: false, start: false });
  const o = { works: [5, 3], sec: 15, fit: 'cover' as const, caption: true, shuffle: true, move: true, qr: true, pair: true, intro: true, wall: 'white' as const, sync: true, plan: parsePlan('12345-0900-1800-5.67-2200-0200-off') };
  const url = new URL(exhibitPath('jt', o), 'https://x');
  expect(parseOptions(Object.fromEntries(url.searchParams))).toEqual({ ...o, start: true });
  expect(url.search).toContain('work=5,3');   // 쉼표가 %2C로 바뀌지 않는다 — 사람이 읽고 고칠 수 있는 주소
});

test('여러 작업 — 고른 차례대로, 같은 번호·이상한 값은 빼고 여섯 개까지', () => {
  expect(parseWorks('5,3,5,x,-1,0,7')).toEqual([5, 3, 7]);
  expect(parseWorks('1,2,3,4,5,6,7,8')).toEqual([1, 2, 3, 4, 5, 6]);
  expect(parseWorks(null)).toEqual([]);
});

test('이어 걸기 — 앞 작업에 나온 사진은 뒤에서 빼고, 빈 묶음은 없앤다', () => {
  const p = (id: number) => ({ id, src: String(id), title: '' });
  const list = (id: number | null, title: string, ids: number[]) => ({ profileName: 'jt', artist: '정태', work: id === null ? null : { id, title }, works: [], photos: ids.map(p) });
  const hangs = toHangs([list(5, '여름', [3, 4]), list(8, '겨울', [4, 1]), list(9, '겹침', [3, 1])]);
  expect(hangs.map((h) => [h.key, h.title, h.photos.map((x) => x.id)])).toEqual([['5', '여름', [3, 4]], ['8', '겨울', [1]]]);
  expect(toHangs([list(null, '', [1])])).toEqual([{ key: 'all', title: null, photos: [p(1)] }]);
});

test('이어 걸기 장면 — 묶음마다 이름 장이 앞에 서고, 섞기·두 장 묶기는 묶음 안에서만', () => {
  const p = (id: number, ratio: number) => ({ id, src: String(id), title: '', ratio });
  const hangs = [{ key: '5', title: '여름', photos: [p(1, 1.5), p(2, 0.66)] }, { key: '8', title: '겨울', photos: [p(3, 0.66), p(4, 0.66), p(5, 1.5)] }];
  const frames = hangFrames(hangs, 'row', true, (photos) => [...photos].reverse());
  expect(frames.map((f) => [f.id, f.work])).toEqual([
    [`${INTRO}:5`, '여름'], ['2', '여름'], ['1', '여름'],
    [`${INTRO}:8`, '겨울'], ['5', '겨울'], ['4+3', '겨울'],
  ]);
  // 묶음이 하나면 예전과 같은 장면 — 주소를 저장해 둔 화면이 그대로 돈다
  expect(hangFrames([hangs[0]], null, true).map((f) => f.id)).toEqual(toFrames(hangs[0].photos, null, true).map((f) => f.id));
});

test('깨진 사진은 기록하게 알려 준다', async () => {
  const p = (id: number) => ({ id, src: String(id), title: `p${id}` });
  const list = [{ id: '1+2', photos: [p(1), p(2)] }, { id: '3', photos: [p(3)] }];
  const missed: number[] = [];
  await findPlayable(list, 1, 1, async (src) => (src === '2' ? src : null), (photo) => missed.push(photo.id));
  expect(missed).toEqual([1]);
});

test('재생 기록 — 날짜별로 더하고, 같은 사진은 한 번만, 14일치만 남긴다', () => {
  let log = addPlayed([], 20261223, { sec: 30, shown: 3, missed: [{ id: 2, title: '사진 2' }] });
  log = addPlayed(log, 20261223, { sec: 15, shown: 2, missed: [{ id: 2, title: '사진 2' }, { id: 9, title: '' }] });
  expect(log).toEqual([{ day: 20261223, sec: 45, shown: 5, missed: [{ id: 2, title: '사진 2' }, { id: 9, title: '' }] }]);
  for (let d = 1; d <= 20; d += 1) log = addPlayed(log, 20261100 + d, { sec: 60 });
  expect(log).toHaveLength(14);
  expect(log[0].day).toBe(20261223);
  expect(log[13].day).toBe(20261108);
});

test('재생 기록 읽기 — 깨진 값은 버리고, 날짜·시간을 사람이 읽는 말로', () => {
  expect(parseLog('{')).toEqual([]);
  expect(parseLog('{"a":1}')).toEqual([]);
  expect(parseLog(JSON.stringify([{ day: 20261222, sec: -5, shown: 'x', missed: [{ id: 'a' }, { id: 3, title: 7 }] }, { day: 'x' }, null, { day: 20261223, sec: 10.9, shown: 2 }])))
    .toEqual([{ day: 20261223, sec: 10, shown: 2, missed: [] }, { day: 20261222, sec: 0, shown: 0, missed: [{ id: 3, title: '7' }] }]);
  expect(dayLabel(20261223)).toBe('12월 23일 (수)');
  expect(durationLabel(59)).toBe('1분 미만');
  expect(durationLabel(4210)).toBe('1시간 10분');
  expect(durationLabel(7200)).toBe('2시간');
});

test('깨진 사진을 건너뛰고 한 바퀴 돈다', async () => {
  const list = [1, 2, 3].map((id) => ({ id: String(id), photos: [{ id, src: String(id), title: '' }] }));
  const ok = (...good: string[]) => async (src: string) => (good.includes(src) ? src : null);
  expect(await findPlayable(list, 0, 1, ok('1', '3'))).toEqual(list[2]);
  expect(await findPlayable(list, 0, -1, ok('1', '2'))).toEqual(list[1]);
  expect(await findPlayable(list, 2, 1, ok('3'))).toEqual(list[2]);
  expect(await findPlayable(list, 0, 1, ok())).toBeNull();
});

test('두 장 묶음 — 한 장만 깨지면 남은 한 장을 걸고, 이름 장은 사진이 없어도 뜬다', async () => {
  const p = (id: number) => ({ id, src: String(id), title: '' });
  const list = [{ id: INTRO, photos: [] }, { id: '1+2', photos: [p(1), p(2)] }, { id: '3', photos: [p(3)] }];
  const ok = (...good: string[]) => async (src: string) => (good.includes(src) ? src : null);
  expect(await findPlayable(list, 0, 1, ok('2'))).toEqual({ id: '1+2', photos: [p(2)] });
  expect(await findPlayable(list, 0, 1, ok('3'))).toEqual(list[2]);
  expect(await findPlayable(list, 2, 1, ok())).toEqual(list[0]);
});

test('사진 비율 — "가로:세로"만 읽는다', () => {
  expect(parseRatio('3:2')).toBe(1.5);
  expect(parseRatio('4:5')).toBe(0.8);
  expect(parseRatio('0:5')).toBeUndefined();
  expect(parseRatio('wide')).toBeUndefined();
  expect(parseRatio(null)).toBeUndefined();
});

test('걸 차례 — 화면과 방향이 다른 사진끼리 두 장씩, 짝이 없으면 혼자, 비율을 모르면 묶지 않는다', () => {
  const p = (id: number, ratio?: number) => ({ id, src: String(id), title: '', ...(ratio ? { ratio } : null) });
  const list = [p(1, 1.5), p(2, 2 / 3), p(3, 1.5), p(4, 0.8), p(5), p(6, 0.5625), p(7, 1)];
  const ids = (lay: 'row' | 'column' | null, intro = false) => toFrames(list, lay, intro).map((f) => f.id);
  expect(ids('row')).toEqual(['1', '2+4', '3', '5', '6', '7']);       // 세로 사진 2·4를 묶고 6은 짝이 없어 혼자
  expect(ids('column')).toEqual(['1+3', '2', '4', '5', '6', '7']);    // 세로 화면에선 가로 사진끼리
  expect(ids(null)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  expect(ids('row', true)[0]).toBe(INTRO);
  expect(toFrames([], 'row', true)).toEqual([]);
  expect(toFrames(list, 'row', false).flatMap((f) => f.photos.map((x) => x.id)).sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

test('화면 방향 — 정사각형에 가까우면 묶지 않는다', () => {
  expect(layFor(1920, 1080)).toBe('row');
  expect(layFor(1080, 1920)).toBe('column');
  expect(layFor(1024, 900)).toBeNull();
});

test('시간표 — 요일, 자정 넘김, 24시간, 위에 있는 줄 먼저', () => {
  const at = (raw: string, when: string) => showAt(parsePlan(raw), 'all', new Date(when));
  // 2026-12-23은 수요일
  expect(at('3-0900-1800-5', '2026-12-23T09:00')).toBe(5);
  expect(at('3-0900-1800-5', '2026-12-23T18:00')).toBe('all');
  expect(at('4-0900-1800-5', '2026-12-23T10:00')).toBe('all');
  expect(at('3-2200-0200-off', '2026-12-23T23:00')).toBe('off');
  expect(at('3-2200-0200-off', '2026-12-24T01:59')).toBe('off');
  expect(at('3-2200-0200-off', '2026-12-23T01:00')).toBe('all');
  expect(at('7-2200-0200-off', '2026-12-28T01:00')).toBe('off');   // 일요일 밤 → 월요일 새벽
  expect(at('3-0000-0000-5', '2026-12-23T12:00')).toBe(5);
  expect(at('3-0000-0000-5', '2026-12-24T00:00')).toBe('all');
  expect(at('3-1000-1100-off.3-0900-1800-5', '2026-12-23T10:30')).toBe('off');
});

test('시간표 주소 — 틀린 줄은 버리고 여덟 줄까지만', () => {
  expect(parsePlan('8-0900-1800-5.1-2500-1800-5.1-0900-1800-<b>.x')).toEqual([]);
  expect(parsePlan('211-0900-1800-all')).toEqual([{ days: [1, 2], from: '09:00', to: '18:00', show: 'all' }]);
  expect(parsePlan(Array(12).fill('1-0900-1800-all').join('.'))).toHaveLength(8);
});

test('같이 넘기기 — 같은 시각이면 같은 차례', () => {
  expect(turnAt(16_000, 8, 3)).toBe(2);
  expect(turnAt(23_999, 8, 3)).toBe(2);
  expect(turnAt(24_000, 8, 3)).toBe(0);
});

test('저장할 스크립트 주소를 화면에서 찾는다', () => {
  expect(assetPaths(String.raw`<script src="/_next/static/chunks/a-1.js"></script><script>f("[\"static/chunks/app/b%5Bc%5D-2.js\"]")</script><link href="/_next/static/css/d.css">`))
    .toEqual(['/_next/static/chunks/a-1.js', '/_next/static/chunks/app/b%5Bc%5D-2.js', '/_next/static/css/d.css']);
});

test('순서 섞기 — 같은 날은 어디서나 같은 순서, 날이 바뀌면 달라지고, 사진이 늘어도 나머지 순서는 그대로', () => {
  const list = Array.from({ length: 12 }, (_, i) => ({ id: i + 1 }));
  const day = dayKey(new Date('2026-12-23T10:00'));
  expect(day).toBe(20261223);
  const today = shuffleByDay(list, day).map((p) => p.id);
  expect([...today].sort((a, b) => a - b)).toEqual(list.map((p) => p.id));
  expect(today).not.toEqual(list.map((p) => p.id));
  expect(shuffleByDay([...list].reverse(), day).map((p) => p.id)).toEqual(today);
  expect(shuffleByDay(list, day + 1).map((p) => p.id)).not.toEqual(today);
  expect(shuffleByDay([...list, { id: 99 }], day).map((p) => p.id).filter((id) => id !== 99)).toEqual(today);
});

test('QR — 기준 구현과 칸 하나까지 같은 무늬, 주소가 길어지면 커지고 너무 길면 만들지 않는다', () => {
  // 'a'를 오류 정정 M으로 담은 21칸 QR (qrcode 패키지 출력과 대조해 둔 값)
  expect(qrMatrix('a')?.map((row) => row.map((dark) => (dark ? '#' : '.')).join(''))).toEqual([
    '#######..#.##.#######', '#.....#.#.##..#.....#', '#.###.#.##.#..#.###.#', '#.###.#.#.##..#.###.#', '#.###.#..#..#.#.###.#',
    '#.....#...##..#.....#', '#######.#.#.#.#######', '........##...........', '#.....#.#.##.##..###.', '#..##......###.###..#',
    '..#.###..##.#.##.....', '.#.#.#.##..#####.#.#.', '##.#..####.##########', '........##..#.....#.#', '#######..###.#..####.',
    '#.....#...#...#...###', '#.###.#..###.#..###..', '#.###.#..#.#####.#...', '#.###.#..#.###.###.##', '#.....#...######.#...',
    '#######.#.#.#..#..##.',
  ]);
  expect(qrMatrix('https://happiness.io.kr/portfolio/hanseoyun/work/12')).toHaveLength(33);
  expect(qrMatrix('x'.repeat(106))).toHaveLength(41);
  expect(qrMatrix('x'.repeat(107))).toBeNull();
  const { d, size } = qrPath([[true, false], [false, true]]);
  expect(size).toBe(10);
  expect(d).toBe('M4 4h1v1h-1zM5 5h1v1h-1z');
});
