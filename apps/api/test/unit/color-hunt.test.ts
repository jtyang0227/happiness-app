import { describe, expect, it } from 'vitest';
import { parsePalette, readPalette } from '../../src/gathering/gathering-color-hunt.controller.js';

const c = (hex: string, name = '색') => ({ hex, name });

describe('readPalette', () => {
  it('3~5개, hex 대문자, 이름의 태그 제거', () => {
    expect(readPalette({ colors: [c('#2b3036', '<b>먹색</b> 바다'), c('#E7B7B0'), c('#D9C9AE')] }))
      .toEqual([{ hex: '#2B3036', name: '먹색 바다' }, { hex: '#E7B7B0', name: '색' }, { hex: '#D9C9AE', name: '색' }]);
  });
  it('[] 는 지우기', () => expect(readPalette({ colors: [] })).toEqual([]));
  it('개수·형식·중복·이름 오류는 400', () => {
    const bad = (b: unknown) => expect(() => readPalette(b as Record<string, unknown>)).toThrow();
    bad(undefined);
    bad({ colors: [c('#111111'), c('#222222')] });
    bad({ colors: Array.from({ length: 6 }, (_, i) => c(`#00000${i}`)) });
    bad({ colors: [c('red'), c('#222222'), c('#333333')] });
    bad({ colors: [c('#111111'), c('#111111'), c('#333333')] });
    bad({ colors: [c('#111111', ' '), c('#222222'), c('#333333')] });
    bad({ colors: [c('#111111', '열세글자가넘는아주긴이름이야'), c('#222222'), c('#333333')] });
  });
});

describe('parsePalette', () => {
  it('깨진 값은 빈 목록', () => {
    expect(parsePalette(null)).toEqual([]);
    expect(parsePalette('{')).toEqual([]);
    expect(parsePalette('[{"hex":"#111111","name":"검정"},{"x":1}]')).toEqual([{ hex: '#111111', name: '검정' }]);
  });
});
