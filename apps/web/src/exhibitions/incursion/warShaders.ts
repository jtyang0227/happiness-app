import { BASE, INK } from './base';

/** 로켓의 길 — 표(uShots) 한 줄에서 읽는다. 셈은 `volley.ts`의 Shot과 짝이다 */
const PATH = /* glsl */ `
uniform highp sampler2D uShots, uBursts;
struct Shot { vec3 a, b, c; float start, span, wide; };
Shot shot(int i) {
  vec4 p = texelFetch(uShots, ivec2(0, i), 0), q = texelFetch(uShots, ivec2(1, i), 0), r = texelFetch(uShots, ivec2(2, i), 0);
  float ya = q.w < .5 ? LAND : r.z, yb = q.w < .5 ? r.z : LAND;
  Shot s;
  s.a = vec3(p.x, ya, p.y);
  s.b = vec3(p.z, yb, p.w);
  s.c = vec3(mix(p.x, p.z, r.x), mix(ya, yb, r.y), mix(p.y, p.w, r.x));
  s.start = q.x; s.span = q.y; s.wide = q.z;
  return s;
}
vec3 along(Shot s, float t) { return mix(mix(s.a, s.c, t), mix(s.c, s.b, t), t); }
/** 처음엔 느리게 솟고 갈수록 빨라진다 */
float headAt(Shot s) { return pow(clamp((uClock - s.start) / s.span, 0., 1.), 1.4); }
float ageAt(Shot s, float t) { return uClock - s.start - s.span * pow(t, 1. / 1.4); }
`;

/** 버섯구름 */
const STALK = /* glsl */ `
/** 옆모습 — 기둥, 아래로 말린 챙, 둥근 갓. (반지름, 높이) 0~1 */
vec4 side(float t) {
  if (t < .42) { float s = t / .42; return vec4(mix(.62, .2, smoothstep(0., .42, s)) + .07 * smoothstep(.6, 1., s), s * .62, 1., 0.); }
  if (t < .66) { float s = (t - .42) / .24; return vec4(mix(.27, 1., sin(s * 1.5708)), .62 + .05 * s - .1 * sin(s * 3.14159), .35, -.8); }
  float s = (t - .66) / .34, a = s * 1.5708;
  return vec4(cos(a) * (1. + .12 * sin(s * 3.14159)), .67 + .33 * sin(a), cos(a), sin(a));
}
/** 겉의 자리 — 땅에서 잰 높이. f = 둘레의 각 */
vec3 stalk(float t, float f, vec4 s) {
  float grow = 1. - exp(-uBoom * .2), wide = t < .42 ? 74. * smoothstep(0., 2.4, uBoom) * (.6 + .4 * grow) : 150. * grow;
  return vec3(cos(f) * s.x * wide, s.y * (uSky - LAND) * .5, sin(f) * s.x * wide);
}
/** 구름바다의 앞이 간 거리 */
float tide() { float t = max(uBoom - 1.2, 0.); return t * 30. + t * t * 1.35; }
`;

/** 연기 뭉치 — TRAIL 로켓의 꼬리, BLAST 폭발, PYRE 타오르는 곳의 기둥, SMOG 도시 사이에 떠도는 연기, CLOUD 버섯구름과 구름바다의 겉에 붙는 솜 */
export const smokeVertex = /* glsl */ `
${BASE}${PATH}${STALK}
attribute vec4 aSeed;
varying vec3 vWorld, vLight;
varying vec2 vCorner, vUv;
varying vec4 vLook;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  int i = int(aSeed.x + .5);
  float hot = 0., fade = 1., size, old = 0., spin = aSeed.z * 6.2832;
  vec3 p, r = vec3(aSeed.z, aSeed.w, fract(aSeed.z * 7.7 + aSeed.w * 3.1)) - .5;
#ifdef TRAIL
  Shot s = shot(i);
  float age = ageAt(s, aSeed.y), life = 21.;
  if (age < 0. || age > life) return;
  p = along(s, aSeed.y);
  // 높이 솟는 로켓은 길이 길다 — 뭉치를 키워 끊기지 않게
  float stretch = clamp((distance(s.a, s.c) + distance(s.c, s.b)) / 430., 1., 2.6);
  size = mix(min(s.wide, 9.), 9., min(stretch - 1., 1.)) * ((.32 + .2 * (stretch - 1.)) * stretch + .7 * (1. - exp(-age * .7)) + .045 * age);
  // 솟아오른 자리에는 연기가 땅을 따라 번진다
  float foot = smoothstep(.09, .0, aSeed.y);
  size *= 1. + foot * 1.4 * (1. - exp(-age * .5));
  p += r * size * (.7 + foot * 5. * (1. - exp(-age * .7))) * vec3(1., mix(1., .25, foot), 1.) + vec3(.5, 0., .18) * age * (.4 + r.x);
  hot = exp(-age * 1.9);
  fade = smoothstep(0., .12, age) * pow(1. - age / life, .95);
  spin += age * .12 * sign(r.x);
  old = age / life;
#endif
#ifdef BLAST
  vec4 b = texelFetch(uBursts, ivec2(0, i), 0);
  float power = texelFetch(uBursts, ivec2(1, i), 0).x, age = uClock - b.w, life = 8.5;
  if (age < 0. || age > life) return;
  float up = b.z > .5 ? -1. : 1.;
  vec3 dir = normalize(vec3(r.x, abs(r.y) * 1.3 + .1, r.z));
  float out_ = 1. - exp(-age * 2.4);
  p = vec3(b.x, b.z > .5 ? uSky : LAND, b.y) + dir * vec3(1., up, 1.) * power * (.25 + out_ * (.75 + .5 * aSeed.y));
  p.y += up * power * (.1 * age + .3 * aSeed.y * out_);
  size = power * (.35 + .42 * out_ + .035 * age) * (.7 + .6 * aSeed.y);
  hot = exp(-age * (.75 + .7 * aSeed.y));
  fade = smoothstep(0., .08, age) * pow(1. - age / life, 1.2);
#endif
#ifdef PYRE
  vec4 b = texelFetch(uBursts, ivec2(0, i), 0);
  float power = texelFetch(uBursts, ivec2(1, i), 0).x, life = 17., age = fract(aSeed.y + uTime / life) * life;
  float up = b.z > .5 ? -1. : 1.;
  p = vec3(b.x, b.z > .5 ? uSky : LAND, b.y) + vec3(.0, up, 0.) * age * power * .27 + vec3(.55, 0., .1) * age * age * .06 * power * .35;
  size = power * (.26 + .058 * age);
  p += r * size * vec3(1., .6, 1.);
  hot = exp(-age * 1.1) * .9;
  fade = smoothstep(0., 1., age) * pow(1. - age / life, 1.3) * .72 * smoothstep(b.z > .5 ? 27. : 15., b.z > .5 ? 40. : 30., uClock);
  spin += age * .08;
#endif
#ifdef SMOG
  p = vec3((fract(aSeed.y + uTime * .0014 * (1. + aSeed.z)) - .5) * 1100., mix(LAND + 14., min(uSky, 420.) - 14., fract(aSeed.w * 5.3)), -190. - 560. * aSeed.w);
  size = 62. + 80. * aSeed.z;
  float wall = abs(aSeed.y + uTime * .0014 * (1. + aSeed.z) - floor(aSeed.y + uTime * .0014 * (1. + aSeed.z)) - .5) * 2.;
  fade = .3 * smoothstep(1., .75, wall) * smoothstep(6., 26., uClock);
#endif
#ifdef CLOUD
  if (uBoom <= 0.) return;
  float upper = mod(aSeed.x, 2.), f = aSeed.z * 6.2832 * 7., grow = 1. - exp(-uBoom * .2);
  if (aSeed.x < 1.5) {
    vec4 s = side(aSeed.y);
    p = stalk(aSeed.y, f, s) + vec3(cos(f) * s.z, s.w, sin(f) * s.z) * (4. + 15. * grow);
    size = (7. + 21. * aSeed.w) * (.35 + .75 * grow);
    hot = exp(-uBoom * (.22 + .3 * aSeed.w)) * .8;
  } else {
    float far = min(tide(), 440.) * sqrt(aSeed.y);
    p = vec3(cos(f) * far, 20. + 18. * n2(vec2(cos(f), sin(f)) * far * .02) + 6. * r.x, sin(f) * far);
    size = 15. + 19. * aSeed.w;
    hot = exp(-uBoom * .3) * .25;
    // 관람객의 지붕 둘레에는 띄우지 않고, 언덕 위로는 처마 아래까지 차오른다
    float mine = length(p.xz + uHeart.xz - uEye.xz);
    if (mine < 20. + size * .7) return;
    if (upper < .5) p.y = mix(-LAND - 11. + 5. * r.x, p.y, smoothstep(40., 130., mine));
  }
  p = upper > .5 ? vec3(uHeart.x - p.x, uSky - p.y, uHeart.z + p.z) : vec3(uHeart.x + p.x, LAND + p.y, uHeart.z + p.z);
  fade = .8 * smoothstep(.4, 2.2, uBoom);
  spin += uBoom * .05 * sign(r.x);
#else
  // 부딪힌 뒤에는 가운데에서 밀려난다
  vec3 push = p - uHeart;
  p += normalize(push + 1e-3) * vec3(1., .25, 1.) * uBoom * uBoom * 2.2 * smoothstep(500., 60., length(push));
  fade *= 1. - .85 * smoothstep(4., 13., uBoom);
#endif
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  if (-mv.z < 6.) return;
  float c = cos(spin), s_ = sin(spin);
  vCorner = position.xy * 2.;
  vUv = mat2(c, s_, -s_, c) * vCorner;
  // 두 도시 사이의 밝은 틈에서 빛을 받는다 — 위의 연기는 아래쪽이, 아래의 연기는 위쪽이 밝다
  vLight = normalize(vec3(-clamp(p.x / 160., -.55, .55), clamp((uHeart.y - 10. - p.y) / 45., -.8, .8), .42));
#ifdef CLOUD
  vLight = normalize((viewMatrix * vec4(normalize(uHeart - p), 0.)).xyz + vec3(0., 0., .95));
#endif
  vLook = vec4(hot, fade, aSeed.z * 71. + aSeed.w * 13., old);
  mv.xy += position.xy * 2. * size;
  vWorld = p;
  gl_Position = projectionMatrix * mv;
}
`;

export const smokeFragment = /* glsl */ `
${INK}
varying vec3 vWorld, vLight;
varying vec2 vCorner, vUv;
varying vec4 vLook;
// 금빛이 차오르면 구름은 골까지 밝아진다
#ifdef CLOUD
#define WASH .24 * uGold
#else
#define WASH 0.
#endif
void main() {
  float r = dot(vCorner, vCorner);
  if (r > 1.) discard;
  float hot = vLook.x;
  vec2 q = vUv * 1.35 + vLook.z;
  float n = f2(q + .35 * vec2(n2(q * .9 + 5.), n2(q * .9 + 19.)), OCTAVES);
  // 오래된 연기는 풀어져 고르게 옅어진다
  float a = smoothstep(1.02, .3 - .2 * vLook.w, sqrt(r) + (n - .5) * mix(1.25, .85, vLook.w)) * vLook.y;
#ifdef SMOG
  a *= smoothstep(1., .3, r);
#else
  // 둥근 판의 가장자리가 드러나지 않게
  a *= smoothstep(1., .72, r);
#endif
  if (a < .012) discard;
  // 빛 쪽으로 조금 옮겨 다시 읽어 뭉게뭉게한 요철을 만든다
  vec2 l = vec2(dot(vUv, vCorner), vCorner.x * vUv.y - vCorner.y * vUv.x) / max(r, .001);
  vec2 toward = vec2(l.x * vLight.x - l.y * vLight.y, l.y * vLight.x + l.x * vLight.y);
  float relief = (n - f2(q + toward * .3, OCTAVES - 1)) * mix(2.1, 1.2, vLook.w);
  float form = dot(vec3(vCorner, sqrt(1. - r)), vLight);
  float lit = clamp(.2 + .5 * form + relief + .25 * (n - .5) + WASH, 0., 1.);
  lit = max(lit, WASH * 1.6);
  vec3 c = mix(vec3(.04, .055, .066), vec3(1.05, .54, .27), lit * lit) + vec3(.045, .07, .085) * lit;
#ifdef CLOUD
  float gap = length(uHeart - vWorld);
  c = mix(vec3(.085, .055, .046), vec3(1.65, .92, .38) * (.4 + .4 * uGold + 1.3 * exp(-gap * .008)), lit * lit) + vec3(.1, .075, .06) * lit;
#else
  c += fire(vWorld, normalize(vec3(vCorner.x, vCorner.y, .4))) * .34 * (.4 + lit);
  c = mix(c, vec3(.95, .48, .18) * (.16 + lit), uGold * .75);
#endif
  c = haze(c, vWorld);
  // 갓 태어난 연기는 속에서부터 탄다
  float ember = smoothstep(.3, .75, n + hot * .5) * hot;
  c = mix(c, mix(vec3(1.5, .42, .1), vec3(3.2, 2.1, 1.1), smoothstep(.45, 1., ember)), clamp(ember * 1.7, 0., 1.));
  gl_FragColor = give(c, a);
}
`;

/** 꼬리의 가는 심지 — 먼 로켓은 이 줄만 남긴다. JET이면 전투기의 비행운 */
export const threadVertex = /* glsl */ `
${BASE}${PATH}
#ifdef JET
uniform vec4 uJets[JET * 3];
vec3 flight(int i, float t) { return uJets[i * 3].xyz + uJets[i * 3 + 1].xyz * t + uJets[i * 3 + 2].xyz * t * t; }
#endif
attribute float aSeed;
varying vec3 vWorld;
varying vec3 vLook;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  int i = int(aSeed + .5);
  float t = position.x, wide, age;
  vec3 p, go;
#ifdef JET
  float now = uClock - uJets[i * 3].w, span = uJets[i * 3 + 1].w, at = now - t * 2.6;
  if (now < 0. || now > span + 3.) return;
  at = clamp(at, 0., span);
  p = flight(i, at); go = flight(i, at + .02) - p;
  age = t * 2.6; wide = .16 + .5 * t;
  vLook = vec3(0., (1. - t) * smoothstep(0., .02, t) * .5 * smoothstep(span + 3., span, now), 0.);
  p += (position.z) * normalize(cross(go, vec3(0., 1., 0.))) * .55;
#else
  Shot s = shot(i);
  float head = headAt(s);
  if (head <= 0.) return;
  t = min(t, head);
  p = along(s, t); go = along(s, t + .01) - along(s, t - .01);
  age = ageAt(s, t);
  float far = s.wide > 0. ? 0. : 1.;
  wide = mix(.5, 1.1, far) * (1. + age * .16);
  vLook = vec3(exp(-age * mix(1.6, .5, far)), exp(-age * mix(.35, .13, far)) * mix(.5, .85, far), far);
#endif
  vec3 side = normalize(cross(go, uEye - p));
  float px = length(p - uEye) / uPx;
  vLook.y *= min(1., wide / (px * .9));
  p += side * position.y * max(wide, px * .9);
  vWorld = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}
`;
export const threadFragment = /* glsl */ `
${INK}
varying vec3 vWorld;
varying vec3 vLook;
void main() {
  vec3 c = mix(vec3(.5, .34, .25), vec3(1.9, .85, .32), vLook.x);
  gl_FragColor = give(mix(haze(c, vWorld), c, vLook.x * .6), vLook.y * (1. - .9 * uGold));
}
`;

/** 빛 덩어리 — HEAD 로켓의 불꽃, FLASH 폭발의 섬광 */
export const flareVertex = /* glsl */ `
${BASE}${PATH}
attribute float aSeed;
varying vec2 vCorner;
varying float vPower;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  int i = int(aSeed + .5);
#ifdef HEAD
  Shot s = shot(i);
  float t = headAt(s);
  if (t <= 0. || t >= 1.) return;
  vec3 p = along(s, t), go = normalize(along(s, t + .01) - p);
  float big = s.wide > 8.8 ? 1. : s.wide > 0. ? .56 : .26;
  float px = length(p - uEye) / uPx, wide = max(4.6 * big, px * 3.4), reach = max(17. * big * (.85 + .3 * n2(vec2(uTime * 19., aSeed))), wide);
  vec3 side = normalize(cross(go, uEye - p));
  p += side * position.x * wide * 2. - go * (.5 - position.y - .18) * reach * 1.3;
  vPower = (s.wide > 0. ? 1.5 : .8) * through(p) * (1.2 - .5 * t);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
#else
  vec4 b = texelFetch(uBursts, ivec2(0, i), 0);
  float power = texelFetch(uBursts, ivec2(1, i), 0).x, age = uClock - b.w;
  if (age < 0. || age > 3.2) return;
  vec4 mv = modelViewMatrix * vec4(b.x, b.z > .5 ? uSky - power * .7 : LAND + power * .7, b.y, 1.);
  mv.xy += position.xy * power * 7.5;
  vPower = smoothstep(0., .16, age) * exp(-age * 1.8) * through(vec3(b.x, 0., b.y));
  gl_Position = projectionMatrix * mv;
#endif
  vCorner = position.xy * 2.;
}
`;
export const flareFragment = /* glsl */ `
${INK}
varying vec2 vCorner;
varying float vPower;
void main() {
#ifdef HEAD
  vec2 q = vec2(vCorner.x, (vCorner.y - .5) * (vCorner.y > .5 ? 2.4 : .72));
  float r = length(q), core = exp(-dot(q * vec2(5., 1.7), q * vec2(5., 1.7)));
  gl_FragColor = beam((vec3(3.4, 2.3, 1.2) * core + WARM * pow(max(1. - r, 0.), 2.6) * .85) * vPower);
#else
  float r = length(vCorner);
  gl_FragColor = beam((WARM * pow(max(1. - r, 0.), 2.8) * .8 + vec3(1.6, 1.1, .6) * exp(-r * r * 60.)) * vPower);
#endif
}
`;

/** 전투기 — 앞이 −z인 작은 기체를 가는 쪽으로 돌려 놓는다 */
export const jetVertex = /* glsl */ `
${BASE}
uniform vec4 uJets[JET * 3];
attribute float aSeed;
varying vec3 vWorld, vTurn;
varying vec3 vLocal;
vec3 flight(int i, float t) { return uJets[i * 3].xyz + uJets[i * 3 + 1].xyz * t + uJets[i * 3 + 2].xyz * t * t; }
void main() {
  int i = int(aSeed + .5);
  float t = uClock - uJets[i * 3].w, span = uJets[i * 3 + 1].w;
  gl_Position = vec4(2., 2., 2., 1.);
  if (t < 0. || t > span) return;
  vec3 at = flight(i, t), go = normalize(flight(i, t + .05) - at), bend = uJets[i * 3 + 2].xyz;
  // 휘는 쪽으로 기울여 난다
  vec3 up = normalize(vec3(0., 1., 0.) + bend * .55), side = normalize(cross(go, up));
  up = cross(side, go);
  mat3 m = mat3(side, up, -go);
  vLocal = position;
  vTurn = m * normal;
  vWorld = at + m * position * uJets[i * 3 + 2].w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.);
}
`;
export const jetFragment = /* glsl */ `
${INK}
varying vec3 vWorld, vTurn;
varying vec3 vLocal;
void main() {
  vec3 n = normalize(vTurn), v = normalize(uEye - vWorld);
  if (dot(n, v) < 0.) n = -n;
  vec3 c = vec3(.13, .14, .15) * (vec3(.4, .52, .6) + WARM * max(dot(n, BEAM), 0.) * 2. + fire(vWorld, n)) + air(reflect(-v, n)) * .22;
  c += vec3(3., 1.6, .7) * smoothstep(.47, .5, vLocal.z) * smoothstep(.1, .03, length(vLocal.xy));
  gl_FragColor = give(haze(c, vWorld), 1.);
}
`;

/** 뜯겨 떠오르는 건물 조각 — 두 땅의 가운데로 끌려간다 */
export const chunkVertex = /* glsl */ `
${BASE}
attribute vec3 aAt;
attribute vec4 aSeed;
varying vec3 vWorld, vTurn, vLocal, vNear;
varying float vRand;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  float side = aAt.y, late = aSeed.w * 13., t = uClock - 45. - late;
  if (t < 0.) return;
  float rise = 1. - exp(-t * t * .012), mid = (LAND + uSky) * .5;
  float from = side > .5 ? uSky : LAND, to = mid + (fract(aSeed.w * 17.) - .5) * 56.;
  vec3 at = vec3(aAt.x, mix(from, to, rise), aAt.z);
  vec3 push = at - uHeart;
  at += normalize(push) * vec3(1., .5, 1.) * uBoom * uBoom * .9;
  float a = aSeed.w * 6. + t * (.1 + .25 * fract(aSeed.w * 9.)), b = aSeed.w * 40. + t * .13;
  mat3 m = mat3(cos(a), sin(a), 0., -sin(a), cos(a), 0., 0., 0., 1.) * mat3(cos(b), 0., -sin(b), 0., 1., 0., sin(b), 0., cos(b));
  vNear = position;
  vLocal = position * aSeed.xyz;
  vTurn = m * normal;
  vWorld = at + m * vLocal;
  vRand = aSeed.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.);
}
`;
export const chunkFragment = /* glsl */ `
${INK}
varying vec3 vWorld, vTurn, vLocal, vNear;
varying float vRand;
void main() {
  // 가장자리는 깨져 나가고, 속의 바닥판이 드러난다
  vec3 e = .5 - abs(vNear);
  float torn = f3(vLocal * 1.1 + vRand * 50., 3);
  if (min(max(e.x, e.y), min(max(e.y, e.z), max(e.x, e.z))) < (torn - .42) * .42) discard;
  vec3 n = normalize(vTurn), v = normalize(uEye - vWorld);
  bool inside = !gl_FrontFacing;
  if (dot(n, v) < 0.) n = -n;
  float a = abs(vNear.x) > .499 ? vLocal.z : vLocal.x;
  vec2 g = vec2(a / .85, vLocal.y / .74), k = floor(g), f = fract(g);
  float px = max(fwidth(g.x), fwidth(g.y)), soft = smoothstep(.4, 1., px);
  float pane = mix(step(.2, f.x) * step(f.x, .8) * step(.25, f.y) * step(f.y, .85), .36, soft) * (abs(vNear.y) > .499 ? 0. : 1.);
  vec3 day = vec3(.42, .56, .64) * .6 + WARM * max(dot(n, BEAM), 0.) * 1.8 + fire(vWorld, n);
  vec3 c = vec3(.17, .155, .14) * (.45 + .9 * torn) * day * (1. - .5 * pane) * (.8 + .4 * step(.86, f.y));
  c += vec3(1., .6, .28) * pane * step(.84, hash2(k + vRand * 90.)) * (1. - soft) * 1.2 * (1. - uGold);
  if (inside) c = vec3(.05, .045, .04) * day * (.5 + smoothstep(.8, .95, fract(vLocal.y / .74)) * 2.);
  gl_FragColor = give(haze(c, vWorld), 1.);
}
`;

/** 뭉게구름의 겉 — STEM 두 땅에서 솟아 가운데서 만나는 버섯구름, 아니면 도시를 덮으며 번지는 구름바다. uv = (둘레, 옆모습) */
const BILLOW = /* glsl */ `
${STALK}
float puff(vec3 p) {
  float s = 0., a = .46;
  for (int i = 0; i < 4; i++) { s += a * abs(2. * n3(p) - 1.); p = p * 2.07 + 5.3; a *= .6; }
  return s;
}
#ifdef STEM
vec4 form(vec2 q) {
  float f = q.x * 6.28318, grow = 1. - exp(-uBoom * .2);
  vec4 s = side(q.y);
  vec3 ring = vec3(cos(f), 0., sin(f)), p = stalk(q.y, f, s);
  vec3 out_ = normalize(ring * s.z + vec3(0., s.w, 0.));
  float b = puff(p * vec3(.021, .025, .021) + vec3(0., -uBoom * .11 * (q.y < .42 ? 1. : .4), 0.) - out_ * uBoom * .03);
  p += out_ * (b * 1.5 - .3) * (8. + 24. * grow) * smoothstep(0., 1.5, uBoom);
  return vec4(p, b);
}
#else
vec4 form(vec2 q) {
  float f = q.x * 6.28318, r = 6. + 930. * pow(q.y, 1.55);
  vec2 at = vec2(cos(f), sin(f)) * r;
  float t = max(uBoom - 1.2, 0.), in_ = tide() - r;
  float wave = puff(vec3(at * .013, t * .05)), fine = puff(vec3(at * .043 + 9., t * .09));
  float body = sqrt(clamp(in_ / 55., 0., 1.));
  float high = body * (21. + 24. * wave + 9. * fine + 13. * exp(-pow((in_ - 30.) / 26., 2.)) * (.4 + wave));
  vec3 p = vec3(at.x, high - 3. + 6. * (body - 1.), at.y);
  // 관람객의 지붕은 구름 위로 드러난다
  float mine = length(at + uHeart.xz - uEye.xz);
  if (uSide < .5) p.y = min(p.y, mix(-LAND - 9. + 3. * wave, 48., smoothstep(18., 150., mine)));
  return vec4(p, wave * .7 + fine * .45);
}
#endif
vec3 settle(vec3 p) { return uSide > .5 ? vec3(uHeart.x - p.x, uSky - p.y, uHeart.z + p.z) : vec3(uHeart.x + p.x, LAND + p.y, uHeart.z + p.z); }
`;

export const cloudVertex = /* glsl */ `
${BASE}${BILLOW}
varying vec3 vWorld, vTurn;
varying float vDeep, vSoft;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  if (uBoom <= 0.) return;
  vec4 a = form(uv), b = form(uv + vec2(.004, 0.)), c = form(uv + vec2(0., .006));
  vec3 p = settle(a.xyz);
  vTurn = normalize(cross(settle(c.xyz) - p, settle(b.xyz) - p));
  vWorld = p;
  vDeep = a.w;
  // 땅에 닿는 자리와 번져 나가는 앞은 흐려진다
#ifdef STEM
  vSoft = smoothstep(0., .16, uv.y);
#else
  vSoft = smoothstep(0., 24., tide() - 6. - 930. * pow(uv.y, 1.55));
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}
`;
export const cloudFragment = /* glsl */ `
${INK}
varying vec3 vWorld, vTurn;
varying float vDeep, vSoft;
// 버섯구름은 또렷하게, 구름바다는 무르게
#ifdef STEM
#define SHARP .42
#else
#define SHARP .16
#endif
/** 가까운 구름에는 더 잔 겹을 얹는다 */
float gNear;
float lump(vec3 p) {
  float s = .56 * abs(2. * n3(p) - 1.) + .3 * abs(2. * n3(p * 2.2 + 3.) - 1.) + .17 * abs(2. * n3(p * 4.6 + 9.) - 1.);
  return gNear > 0. ? s + gNear * (.11 * abs(2. * n3(p * 9.7 + 5.) - 1.) + .06 * abs(2. * n3(p * 21. + 2.) - 1.)) : s;
}
void main() {
  vec3 v = normalize(uEye - vWorld), n = normalize(vTurn);
  float facing_ = dot(n, v);
  if (facing_ < 0.) { n = -n; facing_ = -facing_; }
  // 가까이 볼수록 잔 뭉게 — 세 겹의 잡음으로 겉을 다시 부풀린다
  vec3 q = vWorld * .085 + vec3(0., -uBoom * .1, 0.);
  float E = mix(.1, .03, smoothstep(190., 50., length(uEye - vWorld)));
  gNear = smoothstep(190., 50., length(uEye - vWorld));
  float a = lump(q);
  n = normalize(n - (vec3(lump(q + vec3(E, 0., 0.)), lump(q + vec3(0., E, 0.)), lump(q + vec3(0., 0., E))) - a) * SHARP / E);
  vec3 toward = uHeart - vWorld;
  float gap = length(toward), crease = smoothstep(.12, .8, vDeep * .6 + a * .55), young = exp(-uBoom * .17);
  float key = max(dot(n, toward / gap) * .75 + .25, 0.), glow = exp(-gap * .0075);
  // 골은 어두운 갈색, 등은 금빛 — 하늘 쪽은 푸른 저녁이 조금 남는다
  vec3 c = mix(vec3(.055, .036, .034), vec3(.36, .27, .21), crease) * (1. + .9 * uGold) * (vec3(.5, .37, .3) + vec3(.3, .42, .48) * max(uSide > .5 ? -n.y : n.y, 0.) * .7);
  c += vec3(1.7, .86, .32) * key * (.06 + 1.05 * crease * crease) * (.36 + .34 * uGold + 1.7 * glow);
  // 빛을 등진 가장자리는 얇게 빛이 샌다
  c += vec3(1.6, .74, .24) * pow(1. - facing_, 3.) * (.1 + .8 * glow) * (.2 + .8 * crease);
  // 골마다 아직 타는 불
  c += mix(vec3(1.5, .36, .06), vec3(2.6, 1.5, .6), young) * smoothstep(.34, .04, vDeep * .55 + a * .42) * (young * 2.4 + .12) * exp(-gap * .0045);
  c = haze(c, vWorld);
  float edge = smoothstep(.0, .3, facing_ + .3 * (a - .4));
  gl_FragColor = give(c, edge * vSoft * smoothstep(0., .8, uBoom));
}
`;

/** 충격의 고리 — 두 땅의 가운데를 따라 얇게 번지는 빛 */
export const ringVertex = /* glsl */ `
${BASE}
varying vec2 vRing;
varying vec3 vWorld;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  if (uBoom <= 0.) return;
  float R = 17. * pow(uBoom, 1.16) + 6., f = uv.x * 6.28318;
#ifdef FLAT
  float r = R * uv.y;
  vWorld = uHeart + vec3(cos(f) * r, 1.6 * sin(f * 5. + uBoom) * uv.y, sin(f) * r);
#else
  vWorld = uHeart + vec3(cos(f) * R, (uv.y - .5) * (9. + uBoom * 1.6), sin(f) * R);
#endif
  vRing = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.);
}
`;
export const ringFragment = /* glsl */ `
${INK}
varying vec2 vRing;
varying vec3 vWorld;
void main() {
  // 관람객의 머리 위에 닿기 전에 흩어진다
  float R = length(vWorld.xz - uHeart.xz) / max(vRing.y, .001);
#ifndef FLAT
  R *= vRing.y;
#endif
  float fade = smoothstep(0., .4, uBoom) * exp(-uBoom * .07) * smoothstep(265., 150., R);
#ifdef FLAT
  float r = vRing.y, streak = f3(vec3(cos(vRing.x * 6.28318) * 6., sin(vRing.x * 6.28318) * 6., r * 5. - uBoom * .5), 4);
  vec3 c = vec3(2., 1.05, .42) * (smoothstep(.8, 1., r) * smoothstep(1., .985, r) * (.5 + streak) + pow(r, 4.) * .22 * streak * streak);
#else
  float y = abs(vRing.y - .5) * 2.;
  vec3 c = vec3(3., 2., 1.1) * exp(-y * y * 26.) * 1.6 + vec3(1.5, .7, .26) * pow(1. - y, 3.) * .55;
#endif
  gl_FragColor = beam(c * fade * through(vWorld));
}
`;

/** 가운데의 섬광 — 옆으로 길게 번진다 */
export const heartVertex = /* glsl */ `
${BASE}
varying vec2 vCorner;
void main() {
  vCorner = position.xy * 2.;
  vec4 mv = modelViewMatrix * vec4(uHeart, 1.);
  mv.xy += position.xy * vec2(760., 330.);
  mv.z += 60.;
  gl_Position = projectionMatrix * mv;
}
`;
export const heartFragment = /* glsl */ `
${INK}
varying vec2 vCorner;
void main() {
  if (uBoom <= 0.) discard;
  float on = smoothstep(0., 1.1, uBoom), cool = mix(.2, 1., exp(-uBoom * .5));
  vec2 q = vCorner;
  float r = length(vCorner * vec2(1., .62)), edge = smoothstep(1., .3, length(vCorner));
  vec3 c = vec3(3., 2., 1.1) * exp(-r * r * 260. / (.3 + on)) * 1.7 + vec3(1.5, .66, .22) * exp(-r * 9.) * .85;
  c += vec3(1.7, 1.05, .55) * exp(-abs(q.y) * 62.) * exp(-abs(q.x) * 3.6) * 1.2;
  gl_FragColor = beam(c * on * cool * edge);
}
`;
