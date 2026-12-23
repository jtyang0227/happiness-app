import { describe, expect, it } from 'vitest';
import { isOldIconLaunch } from './pwa';

const launch = { installed: true, pathname: '/explore', search: '', referrer: '', historyLength: 1, navType: 'navigate' };

describe('isOldIconLaunch — 예전에 설치한 아이콘으로 막 열었나', () => {
  it('설치한 앱이 /explore로 막 열리면 첫 화면으로 바꾼다', () => {
    expect(isOldIconLaunch(launch)).toBe(true);
  });
  it.each([
    ['브라우저로 열었다', { installed: false }],
    ['이미 첫 화면이다', { pathname: '/' }],
    ['메뉴·초대장이 붙은 주소다', { search: '?tab=works' }],
    ['다른 화면에서 눌러 왔다', { referrer: 'https://happiness.io.kr/privacy' }],
    ['앱 안에서 옮겨 다녔다', { historyLength: 3 }],
    ['새로고침했다', { navType: 'reload' }],
  ])('%s — 그대로 둔다', (_, patch) => {
    expect(isOldIconLaunch({ ...launch, ...patch })).toBe(false);
  });
});
