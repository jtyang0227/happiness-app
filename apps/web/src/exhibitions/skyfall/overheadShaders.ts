import { BASE } from './shaders';

/** 내려온 지구의 땅 — (u, v, 높이)를 둥근 땅 위의 자리로 옮긴다. uFlip이 -1이면 호수에 비친 모습을 그린다 */
const PLACE = /* glsl */ `
uniform mat3 uAxes;
uniform vec3 uCore;
uniform float uNear, uFlip, uTime;
varying vec3 vWorld;
varying vec2 vAt;
vec3 place(vec3 p) {
  float a = length(p.xy) / RADIUS;
  vec2 d = a > 0. ? normalize(p.xy) : vec2(0.);
  // 멀리서는 납작하다가 다가올수록 산과 건물이 솟아 보인다
  return uCore + uAxes * vec3(d * sin(a), cos(a)) * (RADIUS + p.z * uNear);
}
vec4 view(vec3 p) { return projectionMatrix * viewMatrix * vec4(p.x, p.y * uFlip, p.z, 1.); }
`;

const LIGHT = /* glsl */ `
uniform mat3 uAxes;
uniform float uNear, uFlip;
varying vec3 vWorld;
varying vec2 vAt;
vec3 beam() { return normalize(vec3(uSun.x, -.42, uSun.z)); }
vec3 shine() { return mix(vec3(1.05, .82, .66), vec3(.3, .43, .7), clamp(uNight, 0., 1.)); }
/** 부딪힌 자리에서 번지는 불빛과, 멀수록 푸르게 잠기는 공기 */
vec3 finish(vec3 c) {
  float low = max(vWorld.y, 0.);
  c += vec3(1., .42, .12) * uHeat * (exp(-low / 9.) * .8 + exp(-low / 30.) * .1) * (.3 + .7 * uFront);
  float far = length(vWorld - cameraPosition);
  vec3 air = mix(uMist * .75 + uGlow * .25, vec3(.6, .24, .1), uHeat * uFront * .35 * exp(-low / 60.));
  return mix(c, air, (1. - exp(-max(far - 110., 0.) / 700.)) * .72);
}
vec4 give(vec3 c, float a) { return vec4(uFlip < 0. ? c : tone(c), a); }
`;

export const terrainVertex = /* glsl */ `
${PLACE}
varying vec2 vMap;
void main() {
  vMap = uv;
  vAt = position.xy;
  vWorld = place(position);
  gl_Position = view(vWorld);
}
`;

export const terrainFragment = /* glsl */ `
${BASE}${LIGHT}
uniform sampler2D uMap;
varying vec2 vMap;
/** 바위의 잔주름 — 접힌 잡음이라 날이 선다. 멀면 가는 겹부터 뺀다 */
float crag(vec2 p, float range) {
  float h = 0., a = 1.;
  p += 3. * vec2(n2(p * .11), n2(p * .11 + 7.));
  for (int i = 0; i < CRAGS; i++) {
    h += a * (1. - abs(2. * n2(p) - 1.)) * smoothstep(900. / float(1 + i * i * 2), 300. / float(1 + i * i * 2), range);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 11.; a *= .5;
  }
  return h;
}
void main() {
  if (vWorld.y < 0.) discard;
  vec4 m = textureLod(uMap, vMap, 0.);
  vec2 s = vMap * 2. - 1., grow = 160. + 1980. * s * s;
  vec2 e = 1. / vec2(textureSize(uMap, 0));
  vec2 slope = vec2(textureLod(uMap, vMap + vec2(e.x, 0.), 0.).r - textureLod(uMap, vMap - vec2(e.x, 0.), 0.).r,
                    textureLod(uMap, vMap + vec2(0., e.y), 0.).r - textureLod(uMap, vMap - vec2(0., e.y), 0.).r) / (4. * e * grow);
  float range = length(vWorld - cameraPosition), high = m.r;
  float rough = f2(vAt * .16, 4), fine = mix(f2(vAt * 1.1 + 5., 3), .5, smoothstep(60., 320., range));
  float rocky = uFlip < 0. ? 0. : smoothstep(4., 26., high), here = crag(vAt * .21, range);
  slope += (vec2(crag((vAt + vec2(.7, 0.)) * .21, range), crag((vAt + vec2(0., .7)) * .21, range)) - here) / .7 * 2.6 * rocky;
  vec3 local = normalize(vec3(-slope, 1.)), n = normalize(uAxes * local);
  float steep = 1. - local.z;
  // 숲 → 바위 → 눈
  vec3 c = mix(vec3(.022, .04, .026), vec3(.05, .055, .034), rough) * (.4 + 1.2 * fine);
  c = mix(c, vec3(.12, .11, .11) * (.35 + 1.3 * fine), smoothstep(.1, .22, steep + .25 * rough - .1) * smoothstep(8., 30., high));
  float snow = smoothstep(35., 43., high + 22. * (here * .6 - .5) + 14. * (rough - .5)) * smoothstep(.72, .56, steep + .2 * (fine - .5));
  c = mix(c, vec3(.44, .5, .58), snow);
  // 골짜기는 그늘지고 산마루는 드러난다
  c *= mix(1., (.3 + 1.2 * m.a * m.a) * (.45 + .55 * here), smoothstep(5., 30., high) * (1. - .6 * snow));
  // 도시는 산과 강이 드러난 뒤에 나타난다
  float wake = smoothstep(.35, .95, uNear);
  float urban = smoothstep(.04, .3, m.b) * (1. - smoothstep(14., 30., high)) * wake;
  c = mix(c, vec3(.05, .05, .055) * (.6 + fine), urban * .85);
  float lit = max(dot(n, beam()), 0.);
  vec3 col = c * shine() * (lit * mix(lit * 1.3, 1., snow * .6) * 2.5 + mix(.1, .24, snow));
  // 산마루 너머 뒤쪽이 비쳐 보이는 조각은 그늘로 둔다
  col *= smoothstep(-.12, .1, dot(n, normalize(cameraPosition - vWorld))) * .85 + .15;
  // 물 — 달빛이 비껴 반짝인다
  vec3 v = normalize(cameraPosition - vWorld), w = normalize(n + (vec3(n2(vAt * 2.2 + uTime * .3), n2(vAt * 2.2 + 9.), n2(vAt * 2.2 + 21. - uTime * .3)) - .5) * .12);
  vec3 sea = uMid * .5 + shine() * (.05 + .22 * pow(1. - max(dot(w, v), 0.), 3.) + 1.4 * pow(max(dot(reflect(-beam(), w), v), 0.), 60.));
  col = mix(col, sea, m.g);
  // 거리의 불빛 — 블록 사이로 난 길, 굵은 길, 그리고 흐르는 차
  float dry = 1. - smoothstep(.0, .3, m.g);
  float ca = cos(TURN), sa = sin(TURN);
  vec2 g = mat2(ca, -sa, sa, ca) * vAt / BLOCK;
  vec2 line = abs(fract(g) - .5), cell = floor(g);
  float px = max(fwidth(g.x), fwidth(g.y));
  vec2 road = 1. - smoothstep(.03, .075 + px, .5 - line);
  float wide = max(road.x * step(.72, hash2(vec2(floor(g.x + .5), 3.))), road.y * step(.72, hash2(vec2(floor(g.y + .5), 8.))));
  float cars = smoothstep(.55, .95, sin((g.x + g.y) * 60. + uTime * 2.2 * sign(road.x - road.y)));
  float lamps = max(road.x, road.y) * (.3 + .7 * hash2(cell)) + wide * (.7 + 1.6 * cars);
  col += vec3(1., .56, .2) * lamps * urban * dry * (.12 + 1.15 * m.b) * uNight * .62;
  // 변두리와 골짜기 마을 — 흩어진 창
  vec2 q = vAt * .8, k = floor(q);
  float vill = smoothstep(.55, .8, n2(vAt * .021 + 4.)) * smoothstep(.2, .06, steep) * (1. - smoothstep(9., 24., high)) + .5 * smoothstep(.0, .3, m.b);
  float dot2 = smoothstep(.36 + px, .05, length(fract(q) - .5 - (vec2(hash2(k), hash2(k + 9.)) - .5) * .5));
  col += mix(vec3(1., .66, .3), vec3(.85, .92, 1.), step(.8, hash2(k + 2.))) * dot2 * step(1. - .4 * vill, hash2(k + 5.)) * dry * (1. - snow) * wake * uNight * 1.5;
  if (uCrack > 0.) {
    float cut = min(vein(vAt * .035), vein(vAt * .1 + 5.) + .14), open = uCrack * exp(-max(vWorld.y, 0.) / mix(14., 130., uCrack));
    col = mix(col, col * .3, open * exp(-cut * 10.) * .7);
    col += vec3(1., .42, .12) * open * (exp(-cut * 44.) * 3. + exp(-cut * 9.) * .4);
  }
  // 판의 끝은 뒤의 지구 사진 속으로 스민다
  float edge = smoothstep(1., .82, max(abs(s.x), abs(s.y)));
  gl_FragColor = give(finish(col), smoothstep(0., 1., uNear) * edge);
}
`;

export const houseVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSeed;
${PLACE}
varying vec3 vSide;
varying vec2 vRoof;
varying vec2 vWall;
varying vec4 vHouse;
void main() {
  float ca = cos(TURN), sa = sin(TURN);
  vec2 p = position.xy * aSeed.xy;
  vec3 at = aAt + vec3(p.x * ca - p.y * sa, p.x * sa + p.y * ca, (position.z + .5) * aSeed.z);
  vAt = at.xy;
  vRoof = position.xy;
  vSide = vec3(normal.x * ca - normal.y * sa, normal.x * sa + normal.y * ca, normal.z);
  vWall = vec2(abs(normal.x) > .5 ? p.y : p.x, (position.z + .5) * aSeed.z);
  vHouse = vec4(aSeed.w, aSeed.z, max(aSeed.x, aSeed.y), normal.z);
  vWorld = place(at);
  gl_Position = view(vWorld);
}
`;
export const houseFragment = /* glsl */ `
${BASE}${LIGHT}
varying vec3 vSide;
varying vec2 vRoof;
varying vec2 vWall;
varying vec4 vHouse;
void main() {
  if (vWorld.y < 0.) discard;
  float id = vHouse.x, tall = vHouse.y;
  vec3 n = normalize(uAxes * vSide);
  vec3 skin = mix(vec3(.07, .085, .11), vec3(.17, .15, .14), step(.55, fract(id * 7.3))) * (.7 + .6 * fract(id * 13.7));
  vec3 c = skin * shine() * (max(dot(n, beam()), 0.) * 2. + .22);
  if (abs(vHouse.w) < .5) {
    // 유리창 — 멀어서 점보다 작아지면 고른 빛으로 풀어 준다
    vec2 g = vWall / vec2(.5 + .25 * fract(id * 3.1), .72), k = floor(g), f = fract(g);
    float px = max(fwidth(g.x), fwidth(g.y));
    float pane = smoothstep(.1, .1 + px, f.x) * smoothstep(.9, .9 - px, f.x) * smoothstep(.2, .2 + px, f.y) * smoothstep(.86, .86 - px, f.y);
    float busy = .25 + .4 * fract(id * 5.9), on = step(1. - busy, hash2(k + floor(id * 900.)));
    float glow = mix(pane * on * (.5 + hash2(k + 40.)), busy * .5, smoothstep(.45, 1.1, px));
    vec3 warm = mix(vec3(1., .68, .34), vec3(.72, .86, 1.), step(.62, fract(id * 11.3) * .7 + hash2(k + 7.) * .35));
    c = mix(c, vec3(.02, .03, .045) + uMid * .4, pane * .6 * (1. - smoothstep(.45, 1.1, px)));
    c += warm * glow * (.25 + 1.1 * uNight) * .8;
    // 거리의 불빛이 아래층을 물들인다
    c += vec3(1., .5, .18) * exp(-vWall.y / 3.5) * .3 * uNight;
  } else {
    // 옥상 — 아래에서 올려다보면 가장 잘 보이는 면이라 테두리 불과 기계실, 헬기장을 둔다
    vec2 e = abs(vRoof) * 2.;
    float rim = max(e.x, e.y), one = vHouse.z, lampy = step(.45, fract(id * 17.1));
    c *= .28 + .3 * n2(vRoof * one * 2.5 + id * 90.) + .25 * step(.5, hash2(floor(vRoof * one * 1.1) + id * 50.));
    c += mix(vec3(1., .62, .28), vec3(.5, .78, 1.), step(.6, fract(id * 9.7))) * smoothstep(.9, .94, rim) * smoothstep(1., .98, rim) * lampy * step(14., tall) * uNight * .45;
    float ring = abs(length(vRoof) - .27);
    c += vec3(1., .85, .6) * smoothstep(.035, .015, ring) * step(.72, fract(id * 23.3)) * step(20., tall) * uNight * .4;
  }
  // 뾰족탑 끝의 붉은 등
  if (vHouse.z < 2.) c += vec3(1., .12, .06) * smoothstep(tall * .8, tall, vWall.y + step(.5, vHouse.w) * tall) * (1.2 + sin(uTime * 2.6 + id * 40.));
  gl_FragColor = give(finish(c), smoothstep(.45, 1., uNear));
}
`;

export const mistFragment = /* glsl */ `
${BASE}${LIGHT}
varying vec2 vMap;
void main() {
  if (vWorld.y < 0.) discard;
  vec2 q = vAt * .012 + uTime * .006;
  float d = f2(q + f2(q * 2.1, 3) * .9, 5);
  float body = smoothstep(.5, .82, d) * smoothstep(40., 190., length(vWorld - cameraPosition));
  vec2 s = abs(vMap * 2. - 1.);
  float thick = smoothstep(.5, 1., d);
  vec3 c = shine() * mix(.75, .3, thick) + uMist * .5 + vec3(1., .5, .2) * uHeat * uFront * .1;
  gl_FragColor = give(finish(c), body * .62 * smoothstep(.1, .8, uNear) * smoothstep(1., .75, max(s.x, s.y)));
}
`;
