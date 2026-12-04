/**
 * 색 사냥(시안 H) — 사진의 대표 색을 뽑아 모임장이 고른 색과 맞춘다. 저장 없이 브라우저에서만 계산한다.
 */
export type RGB = [number, number, number];

export const FILL_THRESHOLD = 80;

export function hexToRgb(hex: string): RGB {
  const v = parseInt(hex.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** 사람 눈에 가까운 간이 거리(redmean), 0~약 765 */
export function colorDistance(a: RGB, b: RGB): number {
  const rm = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

/** 거리 → 일치율(%) — 거리 0이면 100, 255 이상이면 0 */
export const matchPercent = (d: number) => Math.max(0, Math.round(100 * (1 - d / 255)));

/** 픽셀 목록에서 대표 색 k개(k-means 8회) */
export function dominantColors(pixels: RGB[], k = 5): RGB[] {
  if (pixels.length === 0) return [];
  const kk = Math.min(k, pixels.length);
  let cs: RGB[] = Array.from({ length: kk }, (_, i) => [...pixels[Math.floor((i * pixels.length) / kk)]] as RGB);
  for (let it = 0; it < 8; it++) {
    const sums = cs.map(() => [0, 0, 0, 0]);
    for (const p of pixels) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < cs.length; c++) {
        const d = (p[0] - cs[c][0]) ** 2 + (p[1] - cs[c][1]) ** 2 + (p[2] - cs[c][2]) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      const s = sums[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    cs = cs.map((c, i) => (sums[i][3] ? [sums[i][0] / sums[i][3], sums[i][1] / sums[i][3], sums[i][2] / sums[i][3]].map(Math.round) as RGB : c));
  }
  return cs;
}

export interface HuntPhotoColors { id: number; imageUrl: string; memberName: string; colors: RGB[] }
export interface HuntSlot { photo: HuntPhotoColors | null; percent: number; filled: boolean }

/**
 * 색마다 가장 가까운 사진을 고른다. 일치율이 높은 쌍부터 정하고, 한 사진은 한 색에만 먼저 쓴다
 * (남은 색은 이미 쓴 사진도 다시 본다). 기준(80%) 미만이면 filled=false로 가장 가까운 값만 준다.
 */
export function assignHunt(targets: string[], photos: HuntPhotoColors[]): HuntSlot[] {
  const pairs: { t: number; p: number; pct: number }[] = [];
  targets.forEach((hex, t) => {
    const rgb = hexToRgb(hex);
    photos.forEach((ph, p) => {
      let best = Infinity;
      for (const c of ph.colors) best = Math.min(best, colorDistance(rgb, c));
      if (best < Infinity) pairs.push({ t, p, pct: matchPercent(best) });
    });
  });
  pairs.sort((a, b) => b.pct - a.pct || a.p - b.p);
  const slots: HuntSlot[] = targets.map(() => ({ photo: null, percent: 0, filled: false }));
  const used = new Set<number>();
  for (const pass of [0, 1]) {
    for (const { t, p, pct } of pairs) {
      if (slots[t].filled || pct < FILL_THRESHOLD || (pass === 0 && used.has(p))) continue;
      slots[t] = { photo: photos[p], percent: pct, filled: true };
      used.add(p);
    }
  }
  for (const { t, p, pct } of pairs) if (!slots[t].filled && pct > slots[t].percent) slots[t] = { photo: photos[p], percent: pct, filled: false };
  return slots;
}

/** 모임장이 바로 고를 수 있는 색 묶음 */
export const HUNT_PRESETS: { label: string; colors: { hex: string; name: string }[] }[] = [
  { label: '겨울 바다', colors: [{ hex: '#2B3036', name: '먹색 바다' }, { hex: '#E7B7B0', name: '새벽 분홍' }, { hex: '#D9C9AE', name: '모래 베이지' }, { hex: '#F4F4F1', name: '갈매기 흰' }, { hex: '#B23A30', name: '등대 빨강' }] },
  { label: '도시 야경', colors: [{ hex: '#141A2E', name: '밤하늘 남색' }, { hex: '#F2B33D', name: '가로등 노랑' }, { hex: '#D7263D', name: '네온 빨강' }, { hex: '#3FA7D6', name: '간판 파랑' }, { hex: '#E8E8E8', name: '헤드라이트' }] },
  { label: '숲·공원', colors: [{ hex: '#3E5C3A', name: '짙은 초록' }, { hex: '#A3B86C', name: '새잎 연두' }, { hex: '#7A5634', name: '나무껍질' }, { hex: '#D9A441', name: '햇살 노랑' }, { hex: '#9DB4C0', name: '흐린 하늘' }] },
];
