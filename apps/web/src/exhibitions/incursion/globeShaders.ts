import { NAMSAN, RIVER } from './city';
import { GLOBE, SPAN } from './planet';

/** 또 하나의 지구 — 자리 셈. `base.ts`가 모든 셰이더에 넣는다. 셈은 `planet.ts`의 poseAt과 짝이다 */
export const POSE = /* glsl */ `
#define GLOBE ${GLOBE.toFixed(1)}
/** 가장 가까운 겉까지 · 멀리 있는 정도 · 열린 하늘 · 거꾸로 선 서울이 드러난 정도 · 그쪽 구름이 짙어진 정도와 뜬 높이 */
uniform float uHigh, uAway, uOpen, uCity, uVeil, uLift;
/** 그쪽 남산의 자리, 공의 가운데, 공의 자리 → 방의 자리 */
uniform vec3 uFoot, uCore;
uniform mat3 uTurn;
/** 또 하나의 지구를 비추는 해 — 지평선 아래에 있다 */
uniform vec3 uSun;
/** 겉의 방향, 남산에서 멀어지는 쪽, 그 옆 — place()가 채우고 facing()이 읽는다 */
vec3 gOut, gFar, gSide;

/** 도시의 자리 (u, v, 높이) → 방의 자리. 머리 위 도시는 공의 겉을 따라 휘어 놓인다 */
vec3 place(vec3 p) {
  if (uSide < .5) return vec3(p.x, LAND + p.z, -p.y);
  vec2 q = vec2(-p.x, ${NAMSAN.v.toFixed(1)} - p.y);
  float d = length(q), a = d / GLOBE, s = sin(a), c = cos(a), b = sin(a * .5);
  vec2 w = d > .01 ? q / d : vec2(1., 0.);
  gOut = vec3(w.x * s, -c, w.y * s); gFar = vec3(w.x * c, s, w.y * c); gSide = vec3(-w.y, 0., w.x);
  // 공의 가운데에서 재면 잔 자리가 뭉개진다 — 발에서 잰다
  return uFoot + uTurn * (vec3(w.x * s, 2. * b * b, w.y * s) * GLOBE + gOut * p.z * uCity);
}
/** 겉의 방향. place()를 먼저 부른다 */
vec3 facing(vec3 n) {
  if (uSide < .5) return vec3(n.x, n.z, -n.y);
  return uTurn * (gOut * n.z - gFar * dot(n.xy, vec2(gSide.z, -gSide.x)) - gSide * dot(n.xy, gSide.xz));
}
/** 보는 줄이 공의 겉(+lift)에 닿는 거리. 빗나가면 −1 */
float strike(vec3 d, float lift) {
  float b = dot(uEye - uCore, d), h = uHigh - lift, c = h * (2. * (GLOBE + lift) + h), k = b * b - c;
  return k < 0. || b > 0. || h < 0. ? -1. : c / (sqrt(k) - b);
}
/** 겉의 한 자리 → 남산에서 잰 (u, v) */
vec2 spotOf(vec3 hit) {
  vec3 l = (hit - uFoot) * uTurn;
  float r = length(l.xz);
  return -l.xz / max(r, .001) * atan(r, GLOBE - l.y) * GLOBE;
}
`;

/** 겉을 칠하는 셈 — 멀 때는 바다와 대륙과 도시의 불빛, 다가오면 산줄기와 길이 드러난다 */
export const LOOK = /* glsl */ `
#define SPAN ${SPAN.toFixed(1)}
uniform sampler2D uChart;
/** 흩어진 두 값 — 자리가 커져도 고르다 */
vec2 lots(vec2 k) { return texelFetch(uNoise, ivec2(k) & 255, 0).rg; }
/** 이 크기의 무늬가 화면 한 점보다 굵은가 */
float shows(float size, float px) { return clamp(size / px * .4 - .3, 0., 1.); }

/** 겹마다 돌려서 잡음의 격자가 드러나지 않게 */
const mat2 VEER = mat2(.8, .6, -.6, .8);
/** 격자가 드러나지 않는 잡음(−0.7~0.7)과 그 기울기 */
vec3 swell(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.), w = 30. * f * f * (f * (f - 2.) + 1.);
  vec2 a = lots(i) * 2. - 1., b = lots(i + vec2(1., 0.)) * 2. - 1., c = lots(i + vec2(0., 1.)) * 2. - 1., d = lots(i + 1.) * 2. - 1.;
  float va = dot(a, f), vb = dot(b, f - vec2(1., 0.)), vc = dot(c, f - vec2(0., 1.)), k = va - vb - vc + dot(d, f - 1.);
  return vec3(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k, a + u.x * (b - a) + u.y * (c - a) + u.x * u.y * (a - b - c + d) + w * (u.yx * k + vec2(vb, vc) - va));
}
/** 산줄기 — (높이, 기울기 둘). 비탈이 선 곳에서는 잔 겹이 눌려, 골짜기가 물길처럼 파인다 */
vec3 ranges(vec2 q, float px) {
  float h = 0., a = .5, size = 2100.;
  vec2 bent = vec2(0.), g = vec2(0.);
  mat2 m = mat2(1.);
  for (int i = 0; i < PEAKS; i++) {
    float k = shows(size, px);
    if (k <= 0.) { h += a * .6; break; }
    // 0에서 접어 등성이를 세운다
    vec3 r = swell(m * q / size + float(i) * 17.3);
    r = vec3(1. - 2. * abs(r.x), -2. * sign(r.x) * r.yz);
    bent += r.yz;
    float w = a / (1. + .22 * dot(bent, bent));
    h += w * mix(.6, r.x, k);
    g += w * k * (r.yz * m) / size;
    a *= .55; size *= .47; m = VEER * m;
  }
  return vec3(h, g);
}
/** 잡음의 0을 따라 난 길. 화면 한 점보다 가늘면 그만큼 흐리다 */
float vein(vec2 q, float size, float wide, float px) {
  vec3 r = swell(q / size);
  float w = max(wide, px * .75), g = length(r.yz);
  return smoothstep(w, w * .2, abs(r.x) / max(g, .05) * size) * wide / w * smoothstep(.15, .5, g);
}
/** 알알이 박힌 불빛 — 멀어져도 화면에서 늘 비슷한 굵기로 남고, 다가오면 갈라진다 */
float grains(vec2 q, float px, float busy) {
  float lv = max(log2(px * 2.3), .5), low = floor(lv), s = 0.;
  for (int i = 0; i < 2; i++) {
    float level = low + float(i);
    vec2 g = q / exp2(level), k = floor(g), a = lots(k + level * 13.), b = lots(k.yx + level * 29. + 71.);
    s += (i == 0 ? 1. - lv + low : lv - low) * step(1. - busy, a.x) * smoothstep(.46, .08, length(g - k - .5 - (vec2(a.y, b.x) - .5) * .5)) * (.25 + 1.9 * b.y * b.y * b.y);
  }
  return s;
}
/** 소용돌이 — 가운데로 갈수록 더 감긴다. 돌려준 z는 가운데에 가까운 정도 */
vec3 whirl(vec2 q, vec2 at, float size, float turn) {
  vec2 d = q - at;
  float r = length(d) / size, a = (turn + uTime * .006 * sign(turn)) * exp(-r * r * .8), c = cos(a), s = sin(a);
  return vec3(at + mat2(c, s, -s, c) * d, r);
}
/** 그쪽 하늘의 구름 — 넓은 띠가 휘돌고, 동해와 남쪽 바다에는 소용돌이가 하나씩 */
float heap(vec2 q, float px) {
  vec3 a = whirl(q, vec2(-9300., -2600.), 4300., 4.6), b = whirl(a.xy, vec2(3300., 11300.), 3700., 6.2);
  vec2 warp = vec2(n2(b.xy / 6100. + 3.), n2(b.xy / 6100. + 41.)) - .5;
  vec2 s = b.xy / vec2(4300., 2900.) + warp * 1.7 + vec2(uTime * .0011, uTime * .0004);
  float c = 0., w = .47, size = 3400.;
  for (int i = 0; i < PUFFS; i++) { c += w * mix(.5, n2(s), shows(size, px)); s = VEER * s * 2.13 + warp * .5 + 9.; w *= .6; size *= .47; }
  c += .19 * exp(-a.z * a.z * 1.5) + .24 * exp(-b.z * b.z * 1.9) - .8 * exp(-b.z * b.z * 260.) - .5 * exp(-a.z * a.z * 120.);
  // 서울 위는 조금 트여 있다가, 가까워지면 뭉게구름이 먼저 닿는다
  float mine = smoothstep(6400., 2400., length(q));
  c -= .05 * mine;
  if (uVeil * mine <= 0.) return c;
  float puff = 0.;
  s = q / 760. + warp * 2.4 + vec2(uTime * .012, uTime * .004); w = .52; size = 760.;
  for (int i = 0; i < PUFFS + 1; i++) {
    float k = shows(size, px);
    if (k <= 0.) { puff += w; break; }
    puff += w * mix(.5, i > 0 ? 1. - abs(2. * n2(s) - 1.) : n2(s), k); s = VEER * s * 2.2 + 5.; w *= .5; size *= .455;
  }
  return mix(c, puff + .085, uVeil * mine);
}
/** (덮은 정도, 도톰한 정도, 해 쪽으로 솟은 정도) */
vec3 clouds(vec2 q, float px) {
  float c = heap(q, px), step_ = max(px * 1.6, mix(210., 70., uVeil));
  return vec3(smoothstep(.54, .74, c), smoothstep(.54, .95, c), clamp((c - heap(q + vec2(-.35, 1.) * step_, px)) * 900. / step_, -1., 1.));
}
/** 구름의 색 — 노을 쪽으로 솟은 등은 밝고, 골에는 아래 도시의 불빛이 밴다 */
vec3 fluff(vec3 cloud, float busy, float day) {
  float noon = smoothstep(-.05, .34, day), dusk = smoothstep(-.3, .02, day), thick = cloud.y;
  vec3 c = vec3(.1, .145, .172) * (.75 + .75 * thick) * (1. + .85 * cloud.z) + vec3(.2, .098, .055) * max(cloud.z, 0.) * (.5 + thick);
  c += vec3(1., .6, .28) * busy * .2 * (1. - thick) * (1. - .5 * cloud.z);
  return c + (vec3(1.5, .78, .38) * noon * 1.2 + vec3(1., .34, .13) * dusk * (1. - noon) * .55) * (.55 + .6 * thick) * (1. + .6 * cloud.z);
}
/** 그쪽의 공기 — 가장자리로 갈수록 두껍다 */
vec3 breath(vec3 c, vec3 n, vec3 v) {
  float rim = pow(1. - max(dot(n, v), 0.), 3.2);
  return mix(c, vec3(.05, .105, .14) + vec3(1.6, .74, .3) * smoothstep(-.22, .22, dot(n, uSun)), clamp(rim * .85 + .05, 0., .92) * (.35 + .65 * uAway));
}
float river(float u) { return 404. + 16. * sin(u / 120. + .5) + .0002 * u * u; }

/** q = 남산에서 잰 자리, n = 겉의 방향, v = 보는 쪽, px = 화면 한 점이 덮는 폭 */
vec3 globe(vec2 q, vec3 n, vec3 v, float px) {
  vec4 m = textureLod(uChart, q / SPAN + .5, max(log2(px / 82.), 0.));
  // 물가 — 지도의 굵은 선에 만과 곶을 더한다
  float bays = 0., a = .5, size = 1500.;
  vec2 s = q;
  for (int i = 0; i < 4; i++) { bays += a * (n2(s / size + float(i) * 11.) - .5) * shows(size, px); a *= .6; size *= .42; }
  float shore = m.r - .5 + bays * .62 * (1. - smoothstep(0., .42, abs(m.r - .5))), soft = clamp(px * .0011, .012, .2);
  float land = smoothstep(-soft, soft, shore);
  float day = dot(n, uSun), noon = smoothstep(-.05, .34, day), dusk = smoothstep(-.3, .02, day);

  // 저녁 하늘의 어스름이 비추는 밤의 땅 — 노을 쪽으로 기운 비탈이 밝다
  float high = m.b * .85 + .15, rough = n2(q / 310.) * .5 + n2(q / 90.) * .5, peak = .35, slope = 1.;
  if (land > 0.) {
    vec3 r = ranges(q, px);
    vec2 g = r.yz * 1900. * high;
    peak = r.x; slope = clamp((.62 - dot(g, vec2(-.34, .94))) / (.62 * sqrt(1. + dot(g, g))), .12, 2.6);
  }
  vec3 wood = mix(vec3(.026, .037, .034), vec3(.056, .057, .046), rough) * (.6 + 1.1 * peak * high);
  vec3 c = wood * slope * vec3(.84, 1.02, 1.1) * 1.25;
  // 산마루에는 눈이 남아 있다
  c += vec3(.075, .1, .118) * smoothstep(.34, .6, peak * high) * smoothstep(.45, .8, m.b) * slope * .7;
  // 바다 — 어둡고, 물가는 얕다
  vec3 sea = mix(vec3(.007, .016, .026), vec3(.016, .042, .05), smoothstep(-.42, 0., shore)) * (.85 + .3 * n2(q / 640.));
  c = mix(sea, c, land);
  // 해가 지는 쪽 — 가는 초승달
  vec3 sun = vec3(1.5, .82, .42) * noon + vec3(.95, .3, .1) * dusk * (1. - noon) * .55;
  c += mix(vec3(.03, .05, .07), wood * 7. * slope, land) * sun * 1.5;
  vec3 half_ = normalize(v + uSun);
  c += (1. - land) * vec3(1.8, .85, .35) * pow(max(dot(n, half_), 0.), 42.) * dusk * 1.4;

  // 도시의 불빛 — 번진 빛, 길, 알알이 박힌 점. 다가올수록 번진 빛은 걷히고 점과 길 사이로 어둠이 드러난다
  float busy = m.g * m.g, near = m.g, ground = smoothstep(-.02, .05, shore), fused = smoothstep(2.5, 26., px);
  float ways = vein(q, 2300., 16., px) * .75 + vein(q + 900., 900., 9., px) * .6 + vein(q + 4000., 330., 5., px) * .55 + vein(q + 7000., 120., 2.6, px) * .5;
  // 비스듬히 볼 때 불빛이 옆으로 퍼지지 않게 조금 잘게
  float dots = grains(q, px * pow(max(dot(n, v), .07), .45), clamp(busy * .95 + near * .15, 0., .8) * mix(1., .35, clamp(m.b * 1.3 - busy * 2., 0., 1.)));
  vec3 warm = mix(vec3(1., .5, .17), vec3(1., .74, .46), smoothstep(.35, 1., busy));
  vec3 light = warm * (busy * mix(.035, .22, fused) + dots * (.5 + .55 * busy) * mix(.55, 1., fused) + ways * near * (.35 + .6 * busy) * mix(.5, 1., fused)) * ground;
  // 한강
  float han = smoothstep(px, -px, abs(q.y + ${NAMSAN.v.toFixed(1)} - river(q.x)) - ${RIVER.toFixed(1)}) * smoothstep(1900., 1300., abs(q.x));
  light *= (1. - .93 * noon) * (1. - .92 * han);
  c = mix(c, sea, han);

  return breath(c + light * 1.7, n, v);
}
`;
