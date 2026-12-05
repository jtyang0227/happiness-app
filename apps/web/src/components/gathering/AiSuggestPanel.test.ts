import { describe, expect, it } from 'vitest';
import { applySuggestion, wouldOverwrite } from './AiSuggestPanel';

const s = { label: 'a', description: '소개', detailDescription: '상세', shootTheme: '', preparationNote: '신발', hashtags: '#출사' };
const empty = { description: '', detailDescription: '', shootTheme: '', preparationNote: '', hashtags: '' };

describe('모임 AI 추천 채우기', () => {
  it('빈 폼은 확인 없이 채우고, 추천이 빈 칸은 그대로 둔다', () => {
    expect(wouldOverwrite(empty, s)).toBe(false);
    expect(applySuggestion({ ...empty, shootTheme: '야경' }, s)).toEqual({ description: '소개', detailDescription: '상세', shootTheme: '야경', preparationNote: '신발', hashtags: '#출사' });
  });
  it('이미 쓴 다른 내용이 있으면 물어본다', () => {
    expect(wouldOverwrite({ ...empty, description: '내가 쓴 소개' }, s)).toBe(true);
    expect(wouldOverwrite({ ...empty, description: '소개', shootTheme: '야경' }, s)).toBe(false);
  });
});
