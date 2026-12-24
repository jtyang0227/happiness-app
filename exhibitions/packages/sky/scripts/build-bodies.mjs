// 그날 밤의 달과 밝은 행성 자리를 뽑아 src/bodies-1941-11-05.json 으로 저장한다. (pnpm --filter @exhibit/sky build:bodies)
// 달은 하룻밤에도 6도쯤 움직여서 1시간 간격으로, 행성은 그대로라 한 번만 뽑는다. 지구 중심에서 본 자리다(달은 최대 1도쯤 다를 수 있다).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { apparentBodyPosition, moonIllumination } from 'js-ephemeris-lite';

const midnightKst = Date.UTC(1941, 10, 4, 15); // 11월 5일 0시(한국 시간)
const jd = (minutes) => (midnightKst + minutes * 60000) / 86400000 + 2440587.5;
const at = (body, minutes) => {
  const p = apparentBodyPosition(body, jd(minutes));
  return [+p.rightAscensionDeg.toFixed(3), +p.declinationDeg.toFixed(3)];
};

const moon = [];
for (let m = 21 * 60; m <= 31 * 60; m += 60) moon.push([m, ...at('moon', m)]);
// 등급은 라이브러리가 계산하지 않는다. 화면에서 점의 크기를 정하려고 어림한 값이다.
const planets = [['목성', 'jupiter', -2.5], ['화성', 'mars', -1.5], ['토성', 'saturn', 0]].map(([name, body, magnitude]) => {
  const [raDeg, decDeg] = at(body, 22 * 60);
  return { name, raDeg, decDeg, magnitude };
});

const out = {
  source: 'js-ephemeris-lite 1.3.1',
  moonLit: +moonIllumination(jd(22 * 60)).illuminatedFraction.toFixed(3),
  moon,
  planets,
};
const file = fileURLToPath(new URL('../src/bodies-1941-11-05.json', import.meta.url));
writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
console.log(`달 ${moon.length}번, 행성 ${planets.length}개 → ${file}`);
