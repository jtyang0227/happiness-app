import { torchScale } from './WallTorch';

describe('벽이 켜지기 전의 불빛', () => {
  it('어디를 비춰도 어둠이 벽 끝까지 닿는다', () => {
    for (const [w, h] of [[1280, 652], [390, 776], [2560, 1372], [320, 260]]) {
      const half = (torchScale(w, h) * 512) / 2;
      expect(half).toBeGreaterThanOrEqual(Math.hypot(w, h)); // 한쪽 귀퉁이를 비춰도 맞은편까지
    }
  });
  it('누르고 있으면 불빛이 커진다', () => {
    expect(torchScale(1280, 652, true)).toBeGreaterThan(torchScale(1280, 652));
  });
});
