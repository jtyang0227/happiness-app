/*
 * Cosmos 모노크롬 (2026-11-29) — DESIGN_PROMPTS/design/DESIGN_PROMPT_cosmos-monochrome.md
 * 웹(apps/web/src/constants/colors.ts)과 동일한 팔레트를 사용한다.
 */
export const COLORS = {
  /* ── Brand ── */
  primary:   '#111111',
  primaryDark: '#000000',
  accent:    '#333333',
  liked:     '#ec4899',
  fav:       '#f59e0b',
  share:     '#10b981',

  /* ── Feedback ── */
  success:   '#00C471',
  successTonal: '#E5F9F0',
  successText:  '#007A45',   // successTonal 위 글자(대비 4.9:1) — 웹 COLORS.successText와 동일
  danger:    '#F04452',
  dangerText: '#C8283A',  // 밝은 바탕 위 작은 빨간 글자(대비 5.5:1) — 웹 COLORS.dangerText와 동일, 어두운 화면은 danger
  warning:   '#FFB800',
  cancel:    '#a9a9ac',

  /* ── Surface ── */
  bg:        '#FAFAFA',
  white:     '#ffffff',
  card:      '#ffffff',
  inputBg:   '#F7F7F7',
  statsBg:   '#F7F7F7',

  /* ── Dark (Login / Signup, 사진 뷰어) ── */
  dark:      '#141414',
  darkDeep:  '#0A0A0A',
  darkAlt:   '#1E1E1E',

  /* ── Border ── */
  border:      '#EBEBEB',
  borderLight: '#F2F2F2',
  borderDark:  '#374151',

  /* ── Text ── */
  textPrimary:   '#111111',
  textSecondary: '#555555',
  textMuted:     '#8A8A8A',
  textHint:      '#B5B5B5',
  textLight:     '#d1d5db',

  /* ── Tag ── */
  tagBg:   '#F2F2F2',
  tagText: '#111111',
};

export const GENRE_META = {
  PORTRAIT:     { emoji: '👤', label: '인물',         color: '#8B5CF6' },
  WEDDING:      { emoji: '💍', label: '웨딩',         color: '#EC4899' },
  LANDSCAPE:    { emoji: '🏔', label: '풍경',         color: '#3B82F6' },
  NATURE:       { emoji: '🌿', label: '자연',         color: '#10B981' },
  STREET:       { emoji: '🚶', label: '스트리트',     color: '#6B7280' },
  ARCHITECTURE: { emoji: '🏛', label: '건축',         color: '#F59E0B' },
  FOOD:         { emoji: '🍽', label: '음식',         color: '#EF4444' },
  TRAVEL:       { emoji: '✈️', label: '여행',         color: '#06B6D4' },
  FASHION:      { emoji: '👗', label: '패션',         color: '#A855F7' },
  LIFESTYLE:    { emoji: '☀️', label: '라이프스타일', color: '#F97316' },
  COMMERCIAL:   { emoji: '📦', label: '상업',         color: '#64748B' },
  FINE_ART:     { emoji: '🎨', label: '파인아트',     color: '#84CC16' },
};

export const GENRE_LIST = Object.entries(GENRE_META).map(([code, meta]) => ({ code, ...meta }));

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
