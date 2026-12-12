/*
 * Cosmos 모노크롬 (2026-11-29) — DESIGN_PROMPTS/design/DESIGN_PROMPT_cosmos-monochrome.md
 * 아래는 이전 Toss 체계 설명이며 구조(플랫·토큰)는 유지, 색만 검정·회색 단계로 바뀌었다.
 * (이전: DESIGN_PROMPTS/design/DESIGN_PROMPT_toss-design-system.md)
 *
 * 기존 AKIRA Neo-Tokyo(레드/시안) + Cosmos 화이트 체계를 전면 폐기하고
 * 토스(Toss)의 시각 언어(블루 단일 브랜드 컬러, 회색조, 플랫 서페이스)로 교체했다.
 * - primary는 블루 하나뿐이며 배경을 칠하는 용도로 쓰지 않고 CTA·활성 상태에만 사용한다.
 * - danger/success/warning은 의미 전달용이며 브랜드 액센트가 아니다.
 * - 그림자에 브랜드 컬러를 tint하지 않는다(플랫 디자인 — 컬러 있는 glow 금지).
 */
export const COLORS = {
  primary:       '#111111',   // 검정 — CTA·활성 상태
  primaryDark:   '#000000',   // hover/pressed
  primaryLight:  '#F2F2F2',   // 옅은 회색 배경(배지, 태그, 선택 상태)
  primaryTonal:  '#E5E5E5',
  accent:        '#333333',   // 그라디언트 등 보조용, 단독 배경 칠하기 금지

  bg:            '#FFFFFF',   // 페이지 배경(Cosmos — 흰색)
  fill:          '#F5F5F5',   // 칩·세그먼트·입력처럼 옅게 칠하는 면
  surface:       '#ffffff',
  surfaceDim:    '#F7F7F7',
  border:        '#EBEBEB',
  borderLight:   '#F2F2F2',

  text:          '#111111',
  textSecondary: '#555555',
  textMuted:     '#8A8A8A',
  textHint:      '#B5B5B5',

  danger:        '#F04452',
  dangerDark:    '#D03040',   // 흰 글자를 얹는 위험 버튼·배지 바탕(5.0:1 — danger는 3.7:1), danger 버튼 hover/pressed
  dangerTonal:   '#FFEEEF',
  dangerText:    '#C8283A',   // 흰 바탕·dangerTonal 위 작은 글자 — danger(#F04452)는 흰 바탕 3.7:1이라 5.5:1로 어둡게(어두운 화면은 danger 그대로)
  success:       '#00C471',
  successTonal:  '#E5F9F0',
  successText:   '#007A45',   // successTonal 위 글자 — success(#00C471)는 연녹 배경에서 대비 3:1 미만이라 4.9:1로 어둡게
  warning:       '#FFB800',

  // Dark 예외 영역 전용 (이미지 뷰어/에디터 — 사진 감상 목적, 브랜드 테마와 무관)
  darkBg:        '#0A0A0A',
  darkSurface:   '#141414',
  darkElevated:  '#1E1E1E',
  darkBorder:    '#2A2A2A',
  darkText:      '#F5F5F5',
  darkTextSub:   '#8A8A8A',
  darkTextHint:  '#5C5C5C',
  darkAccent:    '#FFFFFF',   // 다크 영역 강조(선택·슬라이더·주 버튼) — Cosmos 반전
  darkOnAccent:  '#0A0A0A',   // darkAccent 위 글자

  // Gallery / 이미지 뷰어 전용
  galleryBg:     '#0A0A0A',
  galleryBorder: '#1E1E1E',
};

export const MOOD_COLORS = {
  WARM:       { dot: '#FF7043', bg: '#FFF3E0', label: '따뜻함'    },
  ENERGETIC:  { dot: '#FFB300', bg: '#FFFDE7', label: '에너지'    },
  NATURAL:    { dot: '#43A047', bg: '#E8F5E9', label: '자연스러움' },
  COOL:       { dot: '#1E88E5', bg: '#E3F2FD', label: '시원함'    },
  SERENE:     { dot: '#5E35B1', bg: '#EDE7F6', label: '평온함'    },
  ROMANTIC:   { dot: '#E91E63', bg: '#FCE4EC', label: '로맨틱'    },
  VIBRANT:    { dot: '#FF4081', bg: '#FFF9C4', label: '생동감'    },
  MUTED:      { dot: '#9E9E9E', bg: '#F5F5F5', label: '차분함'    },
  DRAMATIC:   { dot: '#37474F', bg: '#ECEFF1', label: '극적임'    },
  CLEAN:      { dot: '#90A4AE', bg: '#F8F9FA', label: '청결함'    },
  MONOCHROME: { dot: '#607D8B', bg: '#ECEFF1', label: '단색'      },
};

/** bg는 일부 화면이 읽지만 아직 어떤 장르에도 없다(값이 없으면 배경 없음) */
export const GENRE_META: Record<string, { emoji: string; label: string; color: string; bg?: string }> = {
  PORTRAIT:     { emoji: '👤', label: '인물',        color: '#8B5CF6' },
  WEDDING:      { emoji: '💍', label: '웨딩',        color: '#EC4899' },
  LANDSCAPE:    { emoji: '🏔', label: '풍경',        color: '#3B82F6' },
  NATURE:       { emoji: '🌿', label: '자연',        color: '#10B981' },
  STREET:       { emoji: '🚶', label: '스트리트',     color: '#6B7280' },
  ARCHITECTURE: { emoji: '🏛', label: '건축',        color: '#F59E0B' },
  FOOD:         { emoji: '🍽', label: '음식',        color: '#EF4444' },
  TRAVEL:       { emoji: '✈️', label: '여행',        color: '#06B6D4' },
  FASHION:      { emoji: '👗', label: '패션',        color: '#A855F7' },
  LIFESTYLE:    { emoji: '☀️', label: '라이프스타일', color: '#F97316' },
  COMMERCIAL:   { emoji: '📦', label: '상업',        color: '#64748B' },
  FINE_ART:     { emoji: '🎨', label: '파인아트',    color: '#84CC16' },
};

export const GENRE_LIST = Object.entries(GENRE_META).map(([code, meta]) => ({ code, ...meta }));
