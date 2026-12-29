import { BASE, INK } from './base';

/** 지붕 위의 작은 불 — 자리(x, z)와 세기. `room.ts`가 같은 자리에 불꽃을 세운다 */
export const FIRES: [x: number, z: number, power: number][] = [[-4.9, -1.9, 1], [7.4, -3.1, 0.85], [3.7, 7.4, 0.7]];

const NEAR = /* glsl */ `
uniform vec3 uFires[${FIRES.length}];
/** 지붕이 받는 빛 — 지평선의 비스듬한 주황, 두 도시의 푸른 저녁, 불씨, 터지는 폭발 */
vec3 dusk(vec3 p, vec3 n, float sheen) {
  vec3 v = normalize(uEye - p);
  float fres = pow(1. - max(dot(n, v), 0.), 3.);
  vec3 c = (vec3(.19, .28, .33) * (.35 + .65 * max(n.y, 0.)) + WARM * max(dot(n, BEAM), 0.) * .6) * evening(p);
  // 젖은 듯 매끈한 기와에 지평선이 비친다
  c += sheen * (air(reflect(-v, n)) * (.35 + 2.6 * fres) + WARM * pow(max(dot(reflect(-v, n), BEAM), 0.), 9.) * 2.4);
  c += fire(p, n) * .5;
  for (int i = 0; i < ${FIRES.length}; i++) {
    vec3 d = vec3(uFires[i].x, p.y + .35, uFires[i].y) - p;
    float flick = .75 + .5 * n2(vec2(uTime * 7. + float(i) * 9., float(i) * 5.));
    c += WARM * uFires[i].z * burning() * flick * max(.35 + .65 * dot(normalize(d), n), 0.) * 1.5 / (1. + dot(d, d) * 1.6);
  }
  return c;
}
`;

/** 기와 한 장 — aAt 자리, aSeed = 비탈의 기울기 · 난수 · 골 0/마루 1 · 난수. 몇 장은 두 도시가 다가올수록, 올려다볼수록 떠오른다 */
export const tileVertex = /* glsl */ `
${BASE}
attribute vec3 aAt;
attribute vec4 aSeed;
varying vec3 vWorld, vTurn, vLocal;
varying vec3 vKind;
void main() {
  float r = aSeed.y, loose = step(.955, r) * step(.5, aSeed.z) * step(5.4, max(abs(aAt.x), 3. - aAt.z));
  float up = loose * (max(uClock - 46., 0.) * (.05 + .16 * aSeed.w) + uPull * (.35 + 1.5 * aSeed.w));
  float a = aSeed.x + (aSeed.w - .5) * .05 + up * (1.2 - 2. * aSeed.w), ca = cos(a), sa = sin(a);
  float b = (r - .5) * .07 + up * .8, cb = cos(b), sb = sin(b);
  vec3 p = position, n = normal;
  p.xz = mat2(cb, sb, -sb, cb) * p.xz; n.xz = mat2(cb, sb, -sb, cb) * n.xz;
  p.yz = mat2(ca, -sa, sa, ca) * p.yz; n.yz = mat2(ca, -sa, sa, ca) * n.yz;
  vLocal = position;
  vTurn = n;
  vWorld = aAt + p + vec3(0., up, 0.);
  vKind = vec3(aSeed.z, r, aSeed.w);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.);
}
`;

export const tileFragment = /* glsl */ `
${INK}${NEAR}
varying vec3 vWorld, vTurn, vLocal;
varying vec3 vKind;
void main() {
  vec3 n = normalize(vTurn);
  if (!gl_FrontFacing) n = -n;
  vec2 q = vWorld.xz;
  float grain = n2(vWorld.xz * 34. + vWorld.y * 20.), wear = f2(q * 3.1 + vKind.y * 9., 4), old = f2(q * .55 + 3., 3);
  // 손으로 빚은 면의 잔 굴곡
  n = normalize(n + (vec3(n2(vLocal.xz * 30. + vKind.y * 90.), n2(vLocal.xz * 30. + 40.), n2(vLocal.xz * 30. + 80. + vKind.y * 90.)) - .5) * .16);
  vec3 c = mix(vec3(.05, .053, .058), vec3(.105, .104, .1), vKind.z * .7 + .3 * wear) * (.75 + .5 * grain);
  // 이끼와 흙먼지는 골에, 마른 지의류는 마루에
  c = mix(c, vec3(.05, .062, .034) * (.7 + .8 * grain), smoothstep(.5, .72, old + .25 * (wear - .5)) * (1. - .55 * vKind.x) * .85);
  c = mix(c, vec3(.19, .19, .17), smoothstep(.66, .74, wear) * vKind.x * .5);
  c = mix(c, vec3(.1, .078, .062), smoothstep(.62, .82, 1. - old) * .3);
  // 겹친 자리의 그늘
  float joint = smoothstep(.13, .19, vLocal.z);
  c *= 1. - .72 * joint;
  // 골은 양옆의 마루 사이에 깊이 앉아 있다
  c *= mix(.42, 1., vKind.x);
  gl_FragColor = give(c * 1.9 * dusk(vWorld, n, .3 * (.35 + .65 * (1. - wear)) * (1. - joint)), 1.);
}
`;

/** 마루 — 얇은 기와를 켜켜이 쌓고 사이를 흰 회로 메운 띠. uv = 따라 잰 길이 · 바닥부터의 높이 */
export const ridgeFragment = /* glsl */ `
${INK}${NEAR}
varying vec3 vPos, vN;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float h = vUv.y / .083, layer = floor(h), f = fract(h);
  float cut = fract(vUv.x / .33 + hash2(vec2(layer, 3.)) ), wear = f2(vUv * vec2(5., 9.), 4);
  float seam = smoothstep(.62, .8, f) * step(abs(n.y), .6), gap = step(.965, cut) * (1. - seam);
  vec3 stone = mix(vec3(.055, .058, .062), vec3(.11, .108, .1), hash2(vec2(layer, floor(vUv.x / .33)))) * (.7 + .6 * wear);
  vec3 lime = vec3(.2, .19, .17) * (.5 + .7 * wear);
  vec3 c = mix(stone, lime, seam * smoothstep(.75, .4, wear)) * (1. - .7 * gap);
  n = normalize(n + vec3(0., (f - .4) * .5, 0.) * step(abs(n.y), .6));
  gl_FragColor = give(c * 1.05 * dusk(vPos, n, .1 * (1. - seam)), 1.);
}
`;

/** 둘레의 한옥 — 지붕 0, 마루 1, 벽 2 */
export const hanokVertex = /* glsl */ `
${BASE}
attribute vec3 aAt;
attribute vec4 aSeed;
attribute float aRand, aPart;
varying vec3 vWorld, vLocal, vAxis;
varying vec2 vKind;
void main() {
  float ca = cos(aSeed.w), sa = sin(aSeed.w);
  vec3 p = position * aSeed.xyz;
  vLocal = p;
  vKind = vec2(aPart, aRand);
  vAxis = vec3(ca, 0., sa);
  vWorld = aAt + vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.);
}
`;

export const hanokFragment = /* glsl */ `
${INK}${NEAR}
varying vec3 vWorld, vLocal, vAxis;
varying vec2 vKind;
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(n, uEye - vWorld) < 0.) n = -n;
  float wear = f2(vWorld.xz * 1.3 + vKind.y * 40., 4);
  vec3 c, glow = vec3(0.);
  if (vKind.x < .5) {
    // 기왓골 — 마루와 골이 번갈아. 멀면 고른 회색으로 풀린다
    float w = vLocal.x / .36, soft = smoothstep(.3, .9, fwidth(w)), k = sin(w * 6.2832);
    n = normalize(n - vAxis * cos(w * 6.2832) * .5 * (1. - soft));
    float course = fract(vLocal.z / .3), step_ = smoothstep(.0, .2, course) * (1. - soft) + soft;
    c = mix(vec3(.05, .052, .057), vec3(.095, .094, .09), hash2(floor(vec2(w + .25, vLocal.z / .3)) + vKind.y * 60.) * (1. - soft) + .5 * soft);
    c = mix(c, vec3(.05, .06, .036), smoothstep(.55, .75, wear) * .6) * (.55 + .45 * smoothstep(-.7, .6, k) * (1. - soft) + .3 * soft) * (.6 + .4 * step_);
    gl_FragColor = give(haze(c * 1.7 * dusk(vWorld, n, .07), vWorld), 1.);
    return;
  }
  if (vKind.x < 1.5) {
    c = mix(vec3(.07), vec3(.3, .28, .25), smoothstep(.5, .75, fract(vLocal.y / .1)) * .8) * (.6 + .7 * wear);
  } else {
    // 흰 벽과 나무 기둥, 불 켜진 창호지
    bool face = abs(n.y) < .5;
    float a = abs(dot(n, vec3(0., 0., 1.))) > .2 ? vLocal.x : vLocal.z;
    vec2 g = vec2(a / 1.25, vLocal.y / 2.1 + 1.), f = fract(g);
    float post = step(f.x, .1) + step(.93, f.x), paper = step(.16, f.x) * step(f.x, .87) * step(.22, f.y) * step(f.y, .86);
    float lit = step(.42, hash2(vec2(floor(g.x), vKind.y * 90.))), sash = max(step(.86, fract(f.x * 9.)), step(.88, fract(f.y * 8.)));
    c = mix(vec3(.3, .28, .25), vec3(.07, .04, .025), clamp(post + paper * .7, 0., 1.)) * (.7 + .4 * wear);
    glow = vec3(1., .58, .24) * paper * lit * (1. - .75 * sash) * (face ? 1.3 : 0.);
  }
  gl_FragColor = give(haze(c * 1.8 * dusk(vWorld, n, .02) + glow, vWorld), 1.);
}
`;

/** 불씨 — 바람을 타고 떠오른다. 올려다보면 더 빨리 오른다 */
export const emberVertex = /* glsl */ `
${BASE}
attribute vec3 aAt;
attribute vec4 aSeed;
uniform float uRise;
varying vec2 vCorner;
varying float vHeat;
void main() {
  float life = fract(aSeed.y + uRise * (.035 + .05 * aSeed.z));
  vec3 p = aAt + vec3(0., life * (5. + 9. * aSeed.w), 0.);
  p.xz += vec2(sin(life * 9. + aSeed.y * 40.), cos(life * 7. + aSeed.z * 40.)) * (.3 + life * 1.5) + vec2(life * 2.4, -life * .8);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  float size = max(aSeed.x, 1.1 * -mv.z / uPx);
  vHeat = (.12 + .88 * burning()) * smoothstep(0., .06, life) * (1. - life) * (.45 + .55 * sin(uTime * (3. + 8. * aSeed.z) + aSeed.y * 60.)) * min(1., aSeed.x / size * 1.6);
  vCorner = position.xy * 2.;
  mv.xy += position.xy * size * 3.;
  gl_Position = projectionMatrix * mv;
}
`;
export const emberFragment = /* glsl */ `
${INK}
varying vec2 vCorner;
varying float vHeat;
void main() {
  float r = length(vCorner);
  if (r > 1.) discard;
  gl_FragColor = beam((vec3(1.6, .7, .22) * smoothstep(.42, .1, r) * 3. + WARM * pow(1. - r, 3.) * .8) * vHeat);
}
`;

/** 작은 불꽃 — 아래가 넓고 위로 흔들리며 갈라진다 */
export const flameVertex = /* glsl */ `
${BASE}
attribute vec3 aAt;
attribute vec4 aSeed;
varying vec2 vCorner;
varying float vSeed;
void main() {
  vec4 mv = modelViewMatrix * vec4(aAt, 1.);
  vCorner = position.xy + vec2(0., .5);
  vSeed = aSeed.y;
  float on = burning(), tall = aSeed.x * on;
  mv.xy += vec2(position.x * tall, (position.y + .46) * tall * 1.7);
  gl_Position = projectionMatrix * mv;
}
`;
export const flameFragment = /* glsl */ `
${INK}
varying vec2 vCorner;
varying float vSeed;
void main() {
  vec2 q = vCorner;
  float t = uTime * 1.5 + vSeed * 30.;
  float wob = (f2(vec2(q.x * 3. + vSeed * 40., q.y * 2.6 - t), 4) - .5);
  float x = abs(q.x + wob * q.y * .7), wide = .44 * sqrt(max(q.y + .02, 0.)) * (1. - q.y) * 1.9;
  float body = smoothstep(wide, wide * .15, x + .12 * (f2(vec2(q.x * 7., q.y * 6. - t * 2.) + vSeed * 9., 3) - .4));
  float core = smoothstep(.55, .05, x / max(wide, .001) + q.y * .9);
  gl_FragColor = beam((WARM * 1.7 * body + vec3(1.3, .95, .5) * core * 1.4) * smoothstep(1., .7, q.y));
}
`;
