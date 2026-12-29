import { canFilm, filmCrop, filmSize } from './wallFilm';
import { cropLoss } from './myWallPhotos';

test('영상은 세로 화면이면 9:16, 가로 화면이면 16:9', () => {
  expect(filmSize(585, 1150, true)).toEqual([720, 1280]);
  expect(filmSize(1920, 960, true)).toEqual([1920, 1080]);
  expect(filmSize(1920, 960, false)).toEqual([1280, 720]);
});

test('벽 가운데를 꽉 차게 담는다', () => {
  expect(filmCrop(2000, 900, [1280, 720])).toEqual([200, 0, 1600, 900]);
  expect(filmCrop(900, 2000, [720, 1280])).toEqual([0, 200, 900, 1600]);
});

test('찍을 수 없는 브라우저에서는 단추를 내지 않는다', () => {
  expect(canFilm()).toBe(false); // jsdom에는 MediaRecorder가 없다
});

test('벽을 채우면 얼마나 잘려 나가는지', () => {
  expect(cropLoss(1.5, 1.5)).toBe(0);
  expect(cropLoss(2 / 3, 16 / 9)).toBeCloseTo(0.625); // PC 벽에 세로 사진 — 통째로 보여 준다
  expect(cropLoss(3 / 2, 16 / 9)).toBeLessThan(0.34); // 가로 사진은 꽉 채운다
});
