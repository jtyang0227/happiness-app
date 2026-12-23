/** 둘러보기 섹션 — 고른 값은 주소(?tab=)에만 둔다. 뒤로 가기·새로고침·공유가 그대로 된다 (PLANNING_explore-section-modes.md) */
export type ExploreSection = 'home' | 'exhibitions' | 'photos' | 'works';

export function exploreSectionOf(params: URLSearchParams): ExploreSection {
  const tab = params.get('tab');
  if (tab === 'exhibitions' || tab === 'photos' || tab === 'works') return tab;
  // 장르·결 배지의 옛 링크는 사진 목록으로
  return params.has('genre') || params.has('mood') ? 'photos' : 'home';
}

export function exploreSectionOptions(loggedIn: boolean): { value: ExploreSection; label: string }[] {
  return [
    { value: 'home', label: loggedIn ? '홈' : '출사' },
    { value: 'exhibitions', label: '전시' },
    { value: 'photos', label: '사진' },
    { value: 'works', label: '작업' },
  ];
}
