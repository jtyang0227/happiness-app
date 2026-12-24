// 별 자료를 한 번 뽑아 src/stars-1941-11-05.json 으로 저장한다. (pnpm --filter @exhibit/sky build:stars)
// 원자료: star-catalog-lite(TSC1) — Gaia DR3 · Hipparcos · Yale BSC5 에서 온 위치와 밝기.
// 1941-11-05 22:00 한국 시간의 "그날의 적도 좌표"(세차·고유 운동 반영)로 바꿔, 눈으로 보이는 5.0등급까지만 남긴다.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fixedStarPosition } from 'js-ephemeris-lite/fixed-stars';
import { loadLiteStarCatalog } from 'star-catalog-lite';

const SPECIAL_DIRECTION = 64;
const LIMIT_MAG = 5.0;
const epochUtc = Date.UTC(1941, 10, 5, 13, 0, 0); // 22:00 KST
const jd = epochUtc / 86400000 + 2440587.5;

const catalog = await loadLiteStarCatalog();
const rows = [];
for (const star of catalog) {
  if (star.flags & SPECIAL_DIRECTION) continue;
  if (!(star.magnitude <= LIMIT_MAG)) continue;
  const p = fixedStarPosition(catalog, star, jd);
  rows.push([+p.rightAscensionDeg.toFixed(3), +p.declinationDeg.toFixed(3), +star.magnitude.toFixed(2), star.hipId || 0]);
}
rows.sort((a, b) => a[2] - b[2]);

const out = {
  epoch: '1941-11-05T22:00:00+09:00',
  limitMagnitude: LIMIT_MAG,
  source: 'star-catalog-lite 1.3.1 (TSC1: Gaia DR3, Hipparcos, Yale BSC5)',
  columns: ['raDeg', 'decDeg', 'magnitude', 'hip'],
  stars: rows,
};
const file = fileURLToPath(new URL('../src/stars-1941-11-05.json', import.meta.url));
writeFileSync(file, JSON.stringify(out).replace(/\],\[/g, '],\n[') + '\n');
console.log(`${rows.length} stars → ${file}`);
