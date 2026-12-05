import { MOOD_COLORS } from '../constants/colors';

/**
 * 결 P1 (photo-mood/PLANNING_photo-mood-gyeol.md 6절, 시안 D2·E1·F1) — 브라우저에서 결을 읽고 말로 바꾸는 작은 도구들.
 * - moodOfPixels: 서버 apps/api/src/photo/color-analysis.ts 와 같은 규칙(픽셀별 분위기 × 가운데 가중, 톤 제외 30%)
 *   — 모임 사진(gathering_photos)엔 결이 저장돼 있지 않아 앨범에서 바로 읽는다(저장 없음).
 * - phaseMood: 빛 단계(sunlight.lightPhase key)마다 잘 나오는 결 — 해 높이로 정한 추정값.
 * - moodPhrase: "평온함으로", "에너지로"처럼 받침에 맞춘 조사.
 */

export function classifyMood(r: number, g: number, b: number): string {
  const rf = r / 255, gf = g / 255, bf = b / 255;
  const max = Math.max(rf, gf, bf), min = Math.min(rf, gf, bf);
  const delta = max - min;
  const lit = (max + min) / 2;
  const sat = delta < 0.001 ? 0 : delta / (1 - Math.abs(2 * lit - 1));
  let hue = 0;
  if (delta > 0.001) {
    if (max === rf) hue = 60 * (((gf - bf) / delta) % 6);
    else if (max === gf) hue = 60 * ((bf - rf) / delta + 2);
    else hue = 60 * ((rf - gf) / delta + 4);
    if (hue < 0) hue += 360;
  }
  if (lit < 0.15) return 'DRAMATIC';
  if (lit > 0.88) return 'CLEAN';
  if (sat < 0.12) return 'MONOCHROME';
  if (sat < 0.32) return 'MUTED';
  if (sat > 0.75) return 'VIBRANT';
  if (hue < 30 || hue >= 330) return 'WARM';
  if (hue < 70) return 'ENERGETIC';
  if (hue < 160) return 'NATURAL';
  if (hue < 220) return 'COOL';
  if (hue < 270) return 'SERENE';
  return 'ROMANTIC';
}

const TONE = new Set(['DRAMATIC', 'CLEAN']);

/** RGBA 픽셀(행 우선) → 결. 읽을 픽셀이 없으면 null */
export function moodOfPixels(data: ArrayLike<number>, width: number, height: number): string | null {
  const weights = new Map<string, number>();
  const cx = (width - 1) / 2, cy = (height - 1) / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (data[o + 3] < 128) continue;
      // 서버처럼 4비트로 줄인 색으로 판정(같은 사진이면 같은 결이 나오게)
      const q = (v: number) => (v >> 4) * 17;
      const mood = classifyMood(q(data[o]), q(data[o + 1]), q(data[o + 2]));
      const dx = cx > 0 ? (x - cx) / cx : 0, dy = cy > 0 ? (y - cy) / cy : 0;
      weights.set(mood, (weights.get(mood) ?? 0) + 1 + 4 * (1 - Math.min(1, dx * dx + dy * dy)));
    }
  }
  let total = 0, colorTotal = 0;
  for (const [m, w] of weights) { total += w; if (!TONE.has(m)) colorTotal += w; }
  if (total <= 0) return null;
  const skipTone = colorTotal / total >= 0.3;
  let best: string | null = null, bestW = -1;
  for (const [m, w] of weights) {
    if (skipTone && TONE.has(m)) continue;
    if (w > bestW) { best = m; bestW = w; }
  }
  return best;
}

/** 빛 단계 → 잘 나오는 결 (해 높이 추정) */
const PHASE_MOOD: Record<string, string> = {
  night: 'DRAMATIC', blue: 'SERENE', horizon: 'ROMANTIC', golden: 'WARM',
  soft: 'NATURAL', day: 'CLEAN', harsh: 'DRAMATIC',
};
export const phaseMood = (phaseKey: string): string | null => PHASE_MOOD[phaseKey] ?? null;

export const moodLabel = (mood?: string | null) => (mood ? (MOOD_COLORS as any)[mood]?.label ?? null : null);

/** 받침이 있으면 "으로", 없거나 ㄹ받침이면 "로" */
export function withRo(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return `${word}(으)로`;
  const jong = (c - 0xac00) % 28;
  return `${word}${jong === 0 || jong === 8 ? '로' : '으로'}`;
}

/** 받침이 있으면 "이에요", 없으면 "예요" */
export function withIeyo(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return `${word}이에요`;
  return `${word}${(c - 0xac00) % 28 === 0 ? '예요' : '이에요'}`;
}

/** 결별 장수(많은 순, 동점은 먼저 나온 순) — 결 없는 항목은 뺀다 */
export function moodCounts(moods: (string | null | undefined)[]): { mood: string; count: number }[] {
  const m = new Map<string, number>();
  for (const x of moods) if (x) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].map(([mood, count]) => ({ mood, count })).sort((a, b) => b.count - a.count);
}

/** 업로드 완료 알림 한 줄 — 1장: "평온함으로 읽었어요", 여러 장: "4장이 시원함이에요"·"모두 에너지예요"(가장 많은 결이 2장 이상일 때만) */
export function uploadGyeolLine(moods: (string | null | undefined)[]): string | null {
  const counts = moodCounts(moods);
  if (counts.length === 0) return null;
  const top = counts[0];
  const label = moodLabel(top.mood);
  if (!label) return null;
  if (moods.length === 1) return `${withRo(label)} 읽었어요`;
  if (top.count < 2) return null;
  return top.count === moods.length ? `모두 ${withIeyo(label)}` : `${top.count}장이 ${withIeyo(label)}`;
}
