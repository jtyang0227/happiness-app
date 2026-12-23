import { exploreSectionOf, exploreSectionOptions } from './exploreSection';

const at = (q: string) => exploreSectionOf(new URLSearchParams(q));

test('주소의 섹션을 읽는다', () => {
  expect(at('')).toBe('home');
  expect(at('tab=exhibitions')).toBe('exhibitions');
  expect(at('tab=photos')).toBe('photos');
  expect(at('tab=works')).toBe('works');
});

test('모르는 섹션과 초대장 링크는 첫 화면', () => {
  expect(at('tab=spots')).toBe('home');
  expect(at('invite=night.sat')).toBe('home');
});

test('장르·결 옛 링크는 사진 목록을 연다', () => {
  expect(at('genre=PORTRAIT')).toBe('photos');
  expect(at('mood=warm')).toBe('photos');
  expect(at('tab=works&genre=PORTRAIT')).toBe('works');
});

test('비로그인도 전시를 고를 수 있다', () => {
  expect(exploreSectionOptions(false).map(o => o.label)).toEqual(['출사', '전시', '사진', '작업']);
  expect(exploreSectionOptions(true)[0].label).toBe('홈');
});
