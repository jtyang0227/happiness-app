import { LOOK, POSE } from './globeShaders';
import { LAND } from './walk';

/** 인커전 — 모든 셰이더가 같이 쓰는 셈. 잡음은 시작할 때 만든 그림판(uNoise)에서 읽어 휴대폰에서도 가볍다 */
export const BASE = /* glsl */ `
#define LAND ${LAND.toFixed(1)}
uniform float uTime, uClock, uSky, uBoom, uGold, uWhite, uShow, uPull, uPx;
/** 지금 셈하는 도시 — 0 아래, 1 머리 위 */
uniform float uSide;
uniform vec3 uEye, uHeart;
uniform vec2 uScreen;
uniform vec4 uBlast[6];
uniform sampler2D uNoise;
const vec3 WARM = vec3(1., .47, .18);
const vec3 COOL = vec3(.62, .84, .98);

float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); return textureLod(uNoise, (i + f * f * (3. - 2. * f) + .5) / 256., 0.).r; }
/** 초록 칸은 빨강 칸을 (37, 17)만큼 옮긴 값 — 한 번 읽어 앞뒤 두 층을 얻는다 */
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  vec2 rg = textureLod(uNoise, (i.xy + vec2(37., 17.) * i.z + f.xy + .5) / 256., 0.).rg;
  return mix(rg.x, rg.y, f.z);
}
float f2(vec2 p, int n) { float a = .5, s = 0.; for (int i = 0; i < n; i++) { s += a * n2(p); p = p * 2.03 + 7.1; a *= .5; } return s + a; }
float f3(vec3 p, int n) { float a = .5, s = 0.; for (int i = 0; i < n; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= .5; } return s + a; }

${POSE}
/** 하늘 — 처음엔 열린 저녁, 두 도시가 가까워지면 청회색 안개 속에 가는 주황 지평선 하나. 부딪힌 뒤에는 금빛으로 찬다 */
vec3 air(vec3 d) {
  float e = abs(d.y - .045);
  float face = .5 + .5 * dot(normalize(d.xz + 1e-5), vec2(.2, -.98));
  vec3 c = mix(vec3(.066, .108, .125), vec3(.016, .034, .046), smoothstep(0., .7, e));
  c += vec3(.2, .125, .085) * exp(-e * 8.) * (.25 + .75 * face);
  c += vec3(1.15, .4, .115) * exp(-e * 38.) * face * face;
  float h = max(d.y, 0.);
  vec3 eve = mix(vec3(.066, .118, .145), vec3(.01, .025, .047), smoothstep(.0, .72, h));
  // 발아래의 안개는 노을빛이 덜하다
  eve += (vec3(.29, .135, .07) * exp(-h * 5.6) * (.1 + .9 * face) + vec3(1.15, .36, .085) * exp(-h * 21.) * face * face * face) * smoothstep(-.36, .03, d.y);
  c = mix(c, eve, uOpen);
  vec3 gold = vec3(.13, .072, .042) + vec3(1.05, .5, .155) * exp(-e * 5.5);
  c = mix(c, gold * (.45 + .75 * face), uGold);
  float near = max(dot(d, normalize(uHeart - uEye)), 0.), burst = smoothstep(0., .9, uBoom) * (1. - .55 * smoothstep(2., 8., uBoom));
  return c + (vec3(1.5, .8, .34) * pow(near, 60.) + vec3(1., .4, .12) * pow(near, 7.) * .4) * burst;
}
/** 빛의 방향 — 지평선에서 낮게 비껴 온다 */
const vec3 BEAM = normalize(vec3(.16, .05, -1.));
/** 멀수록 공기에 잠긴다. 멀리 떠 있는 또 하나의 지구는 우리 공기를 다 지난 곳에 있어, 낮게 걸린 쪽만 흐리다 */
vec3 haze(vec3 c, vec3 p) {
  vec3 d = p - uEye;
  float far = length(d);
  d /= far;
  float left = exp(-pow(far / mix(500., 820., uOpen), 1.3));
  if (uSide > .5) left = mix(left, exp(-.062 / max(d.y + .03, .03)), uAway);
  return mix(air(d) * (uSide > .5 ? 1. - .3 * uAway : 1.), c, left);
}
/** 둘레에서 터지는 불빛 — 가장 센 여섯 개만 */
vec3 fire(vec3 p, vec3 n) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < 6; i++) {
    vec3 d = uBlast[i].xyz - p;
    float r2 = dot(d, d);
    sum += WARM * uBlast[i].w * max(.25 + .75 * dot(n, d) * inversesqrt(r2 + .01), 0.) / (1. + r2 * .0016);
  }
  vec3 h = uHeart - p;
  float r = dot(h, h);
  sum += vec3(1.4, .8, .36) * smoothstep(0., 1.2, uBoom) * 3.2 * max(.3 + .7 * dot(n, h) * inversesqrt(r + 1.), 0.) / (1. + r * .000028);
  return sum;
}
/** 열린 저녁의 밝기 — 또 하나의 지구가 하늘을 덮으면 먼 곳부터 어두워진다 */
uniform float uShade;
float evening(vec3 p) { return uSide > .5 ? 1. : 1. + .55 * smoothstep(uShade + 160., uShade - 260., length(p - uEye)); }

/** 지붕의 불 — 멀리 있는 동안은 고요하고, 조각이 떨어지기 시작하면 옮겨 붙는다 */
float burning() { return smoothstep(7., 14., uClock); }

/** 안개를 지나온 빛 */
float through(vec3 p) { return exp(-pow(length(p - uEye) / 900., 1.2)); }
`;

/** 칠하는 셰이더(fragment)가 쓰는 셈 */
export const INK = /* glsl */ `
${BASE}
/** 화면에 낼 색 — 청록 그늘과 주황 빛, 가장자리는 어둡게, 필름 같은 잔입자 */
vec4 give(vec3 c, float a) {
  // 밝기만 눌러 주황이 하얗게 바래지 않게, 아주 밝은 곳만 희게 탄다
  float l = dot(c, vec3(.3, .59, .11)) * 1.05 + 1e-5, m = l * (2.51 * l + .03) / (l * (2.43 * l + .59) + .14);
  vec3 each = c * 1.05; each = each * (2.51 * each + .03) / (each * (2.43 * each + .59) + .14);
  c = mix(c * m / l, each, .55);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  l = dot(c, vec3(.3, .59, .11));
  c = mix(vec3(l), c, 1.08) + mix(vec3(-.022, .006, .016), vec3(.03, .004, -.036), smoothstep(.05, .75, l));
  vec2 q = uScreen.x > 0. ? gl_FragCoord.xy / uScreen - .5 : vec2(0.);
  c *= 1. - dot(q, q) * .62 * (1. - uWhite);
  c += (hash2(gl_FragCoord.xy * .37 + fract(uTime * 7.) * 91.) - .5) * .022;
  return vec4(mix(c, vec3(1., .965, .89), uWhite) * uShow, a);
}
/** 빛을 더하는 것 — 뒤의 색 위에 얹힌다 */
vec4 beam(vec3 c) { return vec4((1. - exp(-c * 1.25)) * (1. - uWhite) * uShow, 0.); }
`;

export const plainVertex = /* glsl */ `
${BASE}
varying vec3 vPos;
varying vec3 vN;
varying vec2 vUv;
void main() {
  vPos = position; vN = normal; vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;

/** 하늘은 언제나 가장 먼 곳에 */
export const skyVertex = /* glsl */ `
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.)).xyww;
}
`;

export const skyFragment = /* glsl */ `
${INK}${LOOK}
varying vec3 vPos;
/** 우리 구름이 뜬 높이 */
#define OURS 1150.
void main() {
  vec3 d = normalize(vPos - uEye), c = air(d);
  float e = abs(d.y - .045), dot_ = 1. / uPx;
  if (uOpen > 0.) {
    // 이른 별
    vec3 g = d * 150., k = floor(g);
    vec2 a = lots(k.xy + k.z * 37.);
    c += vec3(.8, .9, 1.) * step(.982, a.x) * smoothstep(.3, 0., length(g - k - .5)) * a.y * a.y * smoothstep(.34, .72, d.y) * uOpen * (.35 + .1 * sin(uTime * 2.4 + a.y * 60.));
  }

  // 또 하나의 지구 — 먼저 가장자리를 두른 공기(해가 지는 쪽은 주황, 나머지는 옅은 푸른빛), 그 위에 겉
  float t = strike(d, 0.), past = length(cross(uEye - uCore, d)) - GLOBE, line = length(uCore - uEye) * dot_;
  if (past > -4. * line) {
    vec3 side = normalize(uEye + d * dot(uCore - uEye, d) - uCore);
    float lit = smoothstep(-.32, .5, dot(side, uSun)), high = max(past, 0.);
    vec3 glow = (vec3(.05, .115, .155) + vec3(1.35, .6, .22) * lit) * exp(-high / 70.) + (vec3(.012, .03, .042) + vec3(.5, .2, .07) * lit) * exp(-high / (420. + 300. * lit));
    c += glow * uAway * exp(-.05 / max(d.y + .03, .03));
    // 떨어지며 위로 끌리는 옅은 결 — 양 어깨에서 하늘로 풀려 올라간다
    if (past > 0. && uOpen > 0.) {
      vec3 axis = normalize(uCore - uEye), across = normalize(cross(axis, vec3(0., 1., 0.)));
      float reach_ = 1. + past / GLOBE, x = dot(side, across) * reach_, y = dot(side, cross(across, axis)) * reach_, above_ = y - sqrt(max(1. - x * x, 0.));
      float along = f2(vec2(x * 4.2 + y * .3, y * .9 - uTime * .04), 3), thread = f2(vec2(x * 21. + along * 1.6, y * 1.5 - uTime * .07), 4);
      float wake = smoothstep(.4, .82, thread) * smoothstep(.28, .66, along) * smoothstep(0., .3, above_) * exp(-above_ * 1.15) * smoothstep(1.2, .75, abs(x)) * smoothstep(-.2, .35, y);
      c += (vec3(.09, .17, .22) + vec3(.5, .22, .09) * lit) * wake * uOpen * .95;
    }
  }
  if (t > 0.) {
    vec3 hit = uEye + d * t, n = (hit - uCore) / GLOBE;
    float slant = max(-dot(n, d), .07);
    c = mix(c, haze(globe(spotOf(hit), n, -d, t * dot_ / slant), hit), smoothstep(0., -1.5 * line, past));
  }

  // 우리 하늘의 높은 구름 — 멀리 있는 지구 앞을 지나고, 그것이 내려오면 둥글게 밀려나 쌓인다
  float reach = OURS / max(d.y + .055, .01), before = t > 0. ? t - reach : 9e3;
  if (d.y > .015 && uOpen > 0. && before > 0.) {
    vec2 s = d.xz * reach / 1500. + vec2(uTime * .0042, uTime * .0016);
    vec2 bend = vec2(n2(s * .7 + 5.), n2(s * .7 + 30.)) - .5;
    float body = f2(vec2(s.x * .62, s.y * 1.25) + bend * 1.5, 5), fine = f2(vec2(s.x * 2.6, s.y * 5.4) + bend * 4., 4);
    float cover = smoothstep(.5, .86, body + .3 * (fine - .5) + .16 * exp(-pow((before - 500.) / 420., 2.)));
    cover *= smoothstep(0., 420., before) * smoothstep(.015, .09, d.y) * uOpen;
    float face = .5 + .5 * dot(normalize(d.xz), vec2(.2, -.98));
    vec3 cloud = mix(vec3(.05, .074, .088), vec3(1.05, .42, .17), exp(-d.y * 4.6) * (.15 + .85 * face * face) * (.45 + .75 * fine)) + vec3(.03, .04, .045) * fine;
    c = mix(c, cloud, cover * .74);
  }

  // 옆으로 길게 누운 구름과 연기 — 지평선 가까이는 불빛을 받는다
  float lying = smoothstep(.62, .1, e) * mix(1., smoothstep(.34, .04, e) * .8, uOpen);
  if (lying > 0.) {
    vec2 flat2 = normalize(d.xz);
    float drift = uTime * .006;
    float lane = f3(vec3(flat2 * 3.2 + drift, d.y * 17.), 5), fine = f3(vec3(flat2 * 9. - drift, d.y * 46.), 4);
    float bank = smoothstep(.46, .8, lane + .22 * (fine - .5));
    vec3 smoke = mix(vec3(.03, .045, .053), vec3(.5, .2, .075), exp(-e * 13.) * (.35 + .65 * fine));
    smoke = mix(smoke, vec3(1., .58, .25) * (.5 + .7 * fine), uGold * .7);
    c = mix(c, smoke, bank * .62 * lying);
  }
  gl_FragColor = give(c, 1.);
}
`;

/** 그쪽 하늘의 구름 — 겉보다 조금 앞에 뜬 껍질. 멀리서 본 겉과 건물로 지은 도시를 한꺼번에 덮는다 */
export const veilVertex = /* glsl */ `
${BASE}
varying vec3 vPos;
void main() {
  vec3 d = normalize(position);
  float t = strike(d, uLift);
  // 빗나간 줄은 가장자리 곁에 둔다 — 점마다 다시 셈한다
  vPos = uEye + d * (t > 0. ? t : max(dot(uCore - uEye, d), 4000.));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.);
  gl_Position.z = min(gl_Position.z, gl_Position.w * .99999);
}
`;
export const veilFragment = /* glsl */ `
${INK}${LOOK}
varying vec3 vPos;
void main() {
  vec3 d = normalize(vPos - uEye);
  float up = strike(d, uLift), thin = smoothstep(60., 620., up);
  if (thin < .02) discard;
  vec3 hit = uEye + d * up, n = normalize(hit - uCore);
  float front = -dot(n, d), px = up / uPx / max(front, .07);
  vec2 q = spotOf(hit);
  vec3 cloud = clouds(q, px);
  float a = cloud.x * .92 * thin * smoothstep(0., .16, front);
  if (a < .01) discard;
  vec2 m = textureLod(uChart, q / SPAN + .5, max(log2(px / 82.), 0.)).rg;
  vec3 c = fluff(cloud, m.g * m.g * smoothstep(.48, .55, m.r), dot(n, uSun));
  // 구름 속에서 이따금 번쩍인다 — 두 하늘이 맞닿을 때 잦아진다
  float wide = uVeil > .5 ? 780. : 2700.;
  vec2 cell = floor(q / wide), l = lots(cell + 5.), off = q / wide - cell - .5 - (l - .5) * .4;
  float beat = uTime * (.22 + .2 * l.x) + l.y * 40., on = step(mix(.8, .62, uVeil), lots(cell + floor(beat) * 7.).x);
  c += vec3(.62, .8, 1.) * on * exp(-fract(beat) * 11.) * (.5 + .5 * sin(fract(beat) * 90.)) * exp(-dot(off, off) * 26.) * mix(.9, .6, uVeil);
  gl_FragColor = give(haze(breath(c, n, -d), hit), a);
}
`;
