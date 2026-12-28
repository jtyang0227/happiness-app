import { LAND } from './walk';

/** 인커전 — 모든 셰이더가 같이 쓰는 셈. 잡음은 시작할 때 만든 그림판(uNoise)에서 읽어 휴대폰에서도 가볍다 */
export const BASE = /* glsl */ `
#define LAND ${LAND.toFixed(1)}
uniform float uTime, uClock, uSky, uBoom, uGold, uWhite, uShow, uPull;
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

/** 도시의 자리 (u, v, 높이) → 방의 자리. 머리 위 도시는 앞을 보는 축으로 반 바퀴 돌린 같은 도시다 */
vec3 place(vec3 p) { return uSide > .5 ? vec3(-p.x, uSky - p.z, -p.y) : vec3(p.x, LAND + p.z, -p.y); }
vec3 facing(vec3 n) { return uSide > .5 ? vec3(-n.x, -n.z, -n.y) : vec3(n.x, n.z, -n.y); }

/** 두 도시 사이의 공기 — 청회색 안개 속에 가는 주황 지평선 하나. 부딪힌 뒤에는 금빛으로 찬다 */
vec3 air(vec3 d) {
  float e = abs(d.y - .045);
  float face = .5 + .5 * dot(normalize(d.xz + 1e-5), vec2(.2, -.98));
  vec3 c = mix(vec3(.066, .108, .125), vec3(.016, .034, .046), smoothstep(0., .7, e));
  c += vec3(.2, .125, .085) * exp(-e * 8.) * (.25 + .75 * face);
  c += vec3(1.15, .4, .115) * exp(-e * 38.) * face * face;
  vec3 gold = vec3(.13, .072, .042) + vec3(1.05, .5, .155) * exp(-e * 5.5);
  c = mix(c, gold * (.45 + .75 * face), uGold);
  float near = max(dot(d, normalize(uHeart - uEye)), 0.), burst = smoothstep(0., .9, uBoom) * (1. - .55 * smoothstep(2., 8., uBoom));
  return c + (vec3(1.5, .8, .34) * pow(near, 60.) + vec3(1., .4, .12) * pow(near, 7.) * .4) * burst;
}
/** 멀수록 공기에 잠긴다 */
vec3 haze(vec3 c, vec3 p) {
  vec3 d = p - uEye;
  float far = length(d);
  return mix(c, air(d / far), 1. - exp(-pow(far / 500., 1.3)));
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
/** 빛의 방향 — 지평선에서 낮게 비껴 온다 */
const vec3 BEAM = normalize(vec3(.16, .05, -1.));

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

export const skyFragment = /* glsl */ `
${INK}
varying vec3 vPos;
void main() {
  vec3 d = normalize(vPos);
  vec3 c = air(d);
  // 옆으로 길게 누운 구름과 연기 — 지평선 가까이는 불빛을 받는다
  float e = abs(d.y - .045);
  vec2 flat2 = normalize(d.xz);
  float drift = uTime * .006;
  float lane = f3(vec3(flat2 * 3.2 + drift, d.y * 17.), 5), fine = f3(vec3(flat2 * 9. - drift, d.y * 46.), 4);
  float bank = smoothstep(.46, .8, lane + .22 * (fine - .5));
  vec3 smoke = mix(vec3(.03, .045, .053), vec3(.5, .2, .075), exp(-e * 13.) * (.35 + .65 * fine));
  smoke = mix(smoke, vec3(1., .58, .25) * (.5 + .7 * fine), uGold * .7);
  c = mix(c, smoke, bank * .62 * smoothstep(.62, .1, e));
  gl_FragColor = give(c, 1.);
}
`;
