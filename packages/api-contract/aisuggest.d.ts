// 모임 만들기 AI 내용 추천 — PLANNING_gathering-ai-suggest.md

/** 칸 하나씩 채울 안 — 빈 문자열이면 그 칸은 건드리지 않는다 */
export interface GatheringSuggestion {
  label: string;
  description: string;
  detailDescription: string;
  /** 공연·전시 모임은 빈 문자열 */
  shootTheme: string;
  preparationNote: string;
  /** "#a #b" 한 줄 */
  hashtags: string;
}

/** POST /gatherings/ai-suggest — 래퍼 없음. 키가 없거나 AI 실패 시 source SAMPLE(기본 문구) */
export interface GatheringSuggestResult {
  source: 'AI' | 'SAMPLE';
  suggestions: GatheringSuggestion[];
}

export interface GatheringSuggestRequest {
  title: string;
  category?: 'OUTING' | 'PERFORMANCE';
}
