import { readFileSync } from 'node:fs';
import { COLORS } from '../constants/colors';
import { contrast } from './contrast';

const css = readFileSync('src/styles/theme.css', 'utf8');
const cssColors = Object.fromEntries([...css.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].toUpperCase()]));
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

test.each(Object.entries(COLORS))('색 %s은 colors.ts와 theme.css가 같다', (name, hex) => {
  expect(cssColors[kebab(name)]).toBe(hex.toUpperCase());
});

test('대비 계산 — 검정과 흰색은 21:1, 같은 색은 1:1', () => {
  expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  expect(contrast('#8A8A8A', '#8A8A8A')).toBe(1);
});

test.each([
  ['text', 'bg'], ['textSecondary', 'bg'], ['textSecondary', 'fill'], ['dangerText', 'bg'], ['dangerText', 'dangerTonal'],
  ['successText', 'successTonal'], ['surface', 'primary'], ['surface', 'dangerDark'], ['darkText', 'darkBg'], ['darkOnAccent', 'darkAccent'],
])('%s 글자는 %s 위에서 4.5:1 이상이다', (fg, bg) => {
  expect(contrast(COLORS[fg], COLORS[bg])).toBeGreaterThanOrEqual(4.5);
});
