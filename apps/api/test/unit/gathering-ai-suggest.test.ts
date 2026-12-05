import { describe, expect, it } from 'vitest';
import { normalizeHashtags, normalizeSuggestions, sampleSuggestions } from '../../src/gathering/gathering-ai-suggest.controller.js';

describe('모임 만들기 AI 내용 추천', () => {
  it('응답 정리 — 모르는 키·태그 제거, 최대 3개, 이름·소개 없는 안 제외', () => {
    const r = normalizeSuggestions({ suggestions: [
      { label: '<b>산책</b>', description: '소개', detailDescription: 'd', shootTheme: 't', preparationNote: 'p', hashtags: ['출사', '#야경', ''], price: '1만원' },
      { label: '', description: 'x' },
      { label: 'a', description: 'b' }, { label: 'c', description: 'd' }, { label: 'e', description: 'f' },
    ] });
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ label: '산책', description: '소개', detailDescription: 'd', shootTheme: 't', preparationNote: 'p', hashtags: '#출사 #야경' });
    expect(r[0]).not.toHaveProperty('price');
    expect(normalizeSuggestions(null)).toEqual([]);
    expect(normalizeSuggestions([{ label: 'x', description: 'y' }])).toHaveLength(1);
  });
  it('해시태그 — 문자열·쉼표도 받고 5개까지', () => {
    expect(normalizeHashtags('#a, b  c #d e f')).toBe('#a #b #c #d #e');
    expect(normalizeHashtags(undefined)).toBe('');
  });
  it('기본 문구 — 제목이 들어가고 공연은 촬영 테마가 비어 있다', () => {
    const o = sampleSuggestions('성수동 필름 스냅', false);
    expect(o).toHaveLength(3);
    expect(o.every((s) => s.description.includes('성수동 필름 스냅') && s.shootTheme)).toBe(true);
    expect(sampleSuggestions('뮤지컬', true).every((s) => s.shootTheme === '')).toBe(true);
  });
});
