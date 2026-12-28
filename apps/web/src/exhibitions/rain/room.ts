import {
  AdditiveBlending, BackSide, CircleGeometry, Color, DoubleSide, FogExp2, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh,
  Matrix4, Mesh, NormalBlending, PerspectiveCamera, PlaneGeometry, Quaternion, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';
import { NOISE, worldVertex } from '../spring/shaders';

/** 멀리 갈수록 비에 잠기는 정도 */
const DENSE = 0.042;
/** 빗줄기가 내리는 넓이(반지름) */
const SPREAD = 30;
const HORIZON: [number, number, number] = [0.05, 0.075, 0.1];

/** 빗줄기 하나의 빠르기·길이·지금 높이 — 빗줄기와 바닥의 물결이 같은 셈을 쓴다 */
const FALL = /* glsl */ `
attribute vec2 aPlace;
attribute vec4 aSeed;
uniform float uTime, uFall, uStill, uRain, uDense, uShow;
uniform vec3 uTouch;
#ifdef CLOSE
// 몸 가까이의 가는 비 — 사람 둘레 상자 안에서만 내린다. 자리는 땅에 붙어 있어 걸어도 따라오지 않는다
const float TOP = 6.;
const float BOX = 13.;
vec2 spot() { return cameraPosition.xz + mod(aPlace - cameraPosition.xz, BOX) - BOX * .5; }
float edge(float far) { return smoothstep(BOX * .5, BOX * .36, far); }
#else
const float TOP = 12.;
vec2 spot() { return aPlace; }
float edge(float far) { return 1.; }
#endif
float fallSpeed() { return mix(2.6, 5.4, aSeed.x); }
float fallLength() { return mix(1., 3.4, aSeed.y); }
float fallPhase() { return fract(uFall * fallSpeed() / (TOP + fallLength()) + aSeed.z); }
/** 비가 가늘 때는 일부만 내린다 */
float fallShown() { return smoothstep(uRain, uRain - .08, fract(aSeed.x * 7.31 + aSeed.z * 3.77)); }
/** 바람결 — 밝은 띠가 들을 천천히 지나간다 */
float gust() { float g = .5 + .5 * sin(spot().x * .21 + spot().y * .13 - uTime * .7); return .3 + .7 * g * g; }
/** 바닥을 누른 자리 둘레의 비가 잠깐 밝아진다 */
float wake() { vec2 d = spot() - uTouch.xy; return 2.5 * exp(-dot(d, d) / 7.) * exp(-uTouch.z * .7); }
`;

const strandVertex = /* glsl */ `
${FALL}
uniform float uFlip, uThin;
varying float vAlong, vAcross, vLight;
void main() {
  float len = fallLength();
  float head = TOP - fallPhase() * (TOP + len);
  vAlong = position.y + .5;
  vAcross = position.x * 2.;
  // 붙잡힌 비는 꼬리를 거둔다. 가까운 것은 물방울(bead)로 바뀌고, 먼 것은 작은 빛으로 남는다
  float seen = len * mix(1., .1, uStill);
  vec2 here = spot();
  vec3 at = vec3(here.x, max(0., head + seen * vAlong), here.y);
  vec2 toEye = cameraPosition.xz - here;
  float far = length(toEye);
#ifdef CLOSE
  float want = mix(.003, .007, aSeed.w);
#else
  float want = mix(.008, .022, aSeed.w);
#endif
  float wide = max(want, far * uThin); // 멀어도 한 점보다 가늘어지지 않게, 대신 그만큼 흐리게
  at.xz += normalize(vec2(toEye.y, -toEye.x)) * position.x * wide;
  at.y *= uFlip;
  vLight = fallShown() * (want / wide) * (gust() + wake()) * (1. + 3.4 * uStill) * smoothstep(.3, 1.3, far) * edge(far)
    * exp(-far * far * uDense * uDense) * uShow * (1. - uStill * smoothstep(13., 6., far));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const strandFragment = /* glsl */ `
uniform vec3 uGlow;
uniform float uGain;
varying float vAlong, vAcross, vLight;
void main() {
  // 떨어지는 끝이 가장 밝고, 위로 갈수록 꼬리처럼 흐려진다
  float body = .12 + .88 * pow(1. - vAlong, 2.2);
  gl_FragColor = vec4(uGlow * vLight * body * (1. - vAcross * vAcross) * uGain, 1.);
}
`;

/** 하늘과 먼 오름 — 하늘, 젖은 바닥에 비친 하늘, 물방울 속 풍경이 같은 함수를 부른다 */
const SKY = /* glsl */ `
${NOISE}
float ridge(float a, float k) { return noise(vec3(cos(a) * k, sin(a) * k, k)) * .7 + noise(vec3(cos(a) * k * 2.7, sin(a) * k * 2.7, 9.)) * .3; }
vec3 sky(vec3 dir) {
  // 들어선 쪽 앞 하늘이 조금 더 밝다 — 방향을 잃지 않게
  float side = .5 + .5 * dot(normalize(dir.xz + 1e-4), vec2(0., -1.));
  float cloud = noise(vec3(dir.xz / (abs(dir.y) + .25) * 1.4, uTime * .02)) * .6 + noise(vec3(dir.xz / (abs(dir.y) + .2) * 3.4, uTime * .035)) * .4;
  vec3 low = uHorizon * (.9 + 1.7 * side * side) * (.62 + .76 * cloud);
  vec3 col = mix(low, uHorizon * (.1 + .22 * cloud * cloud), smoothstep(0., .5, dir.y));
  // 비안개 너머로 겹쳐 선 오름 두 겹
  if (dir.y > .2) return col;
  float a = atan(dir.x, -dir.z);
  float h1 = .05 + .13 * smoothstep(.3, .85, ridge(a, 1.6));
  float h2 = .015 + .1 * smoothstep(.35, .8, ridge(a + 2., 2.4));
  col = mix(col, uHorizon * (.62 + .5 * side) * (.75 + smoothstep(h1, 0., dir.y) * .5), smoothstep(h1 + .006, h1 - .006, dir.y));
  col = mix(col, uHorizon * (.34 + .28 * side) * (.7 + smoothstep(h2, 0., dir.y) * 1.1), smoothstep(h2 + .005, h2 - .005, dir.y));
  return col;
}
`;

const ringVertex = /* glsl */ `
${FALL}
uniform float uHeld, uRing;
varying vec2 vUv;
varying float vAge, vLight;
void main() {
  float len = fallLength();
  float period = (TOP + len) / fallSpeed();
  // 빗줄기 끝이 바닥에 닿은 뒤로 흐른 시간
  vAge = fract(fallPhase() - TOP / (TOP + len) + 1.) * period + uHeld; // 비가 멈춰도 이미 번지던 물결은 마저 번진다
  vUv = position.xy * 2.;
  vec2 here = spot();
  float size = mix(.7, 1.7, aSeed.w);
  vec3 at = vec3(here.x + position.x * size, .004, here.y + position.y * size);
  float far = length(at - cameraPosition);
  vLight = fallShown() * (gust() + wake()) * exp(-vAge * 1.6) * edge(far) * exp(-far * far * uDense * uDense) * uShow * uRing;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const ringFragment = /* glsl */ `
uniform vec3 uGlow;
varying vec2 vUv;
varying float vAge, vLight;
void main() {
  float r = length(vUv);
  // 물결은 한 겹이 아니라 뒤따르는 잔물결이 있고, 하늘을 마주한 쪽 마루가 더 밝다
  float d = r - vAge * .6;
  float ring = smoothstep(.05, 0., abs(d)) + .45 * smoothstep(.035, 0., abs(d + .11)) + .2 * smoothstep(.03, 0., abs(d + .2));
  float facing = .45 + .55 * smoothstep(-1., 1., vUv.y / max(r, .01) * sign(d + .02));
  gl_FragColor = vec4(uGlow * vLight * ring * facing * step(r, 1.) * .9, 1.);
}
`;

/** 빗줄기가 닿은 자리에서 튀어 오르는 물 — 비가 멈추면 튀던 물도 그 자리에 떠 있다 */
const splashVertex = /* glsl */ `
${FALL}
varying vec2 vUv;
varying float vAge, vLight, vSeed;
void main() {
  float len = fallLength();
  vAge = fract(fallPhase() - TOP / (TOP + len) + 1.) * (TOP + len) / fallSpeed();
  vec2 here = spot();
  vec2 toEye = cameraPosition.xz - here;
  float far = length(toEye);
  vUv = vec2(position.x * 2., position.y + .5);
  vSeed = aSeed.w;
  float size = mix(.16, .34, aSeed.y);
  vec3 at = vec3(here.x, (position.y + .5) * size, here.y);
  at.xz += normalize(vec2(toEye.y, -toEye.x)) * position.x * size * 1.3;
  vLight = fallShown() * step(vAge, .42) * edge(far) * smoothstep(13., 5., far) * uShow;
  // 튀지 않을 때는 그리지 않는다
  gl_Position = vLight < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const splashFragment = /* glsl */ `
uniform vec3 uGlow;
varying vec2 vUv;
varying float vAge, vLight, vSeed;
void main() {
  float t = vAge / .42;
  float ink = 0.;
  for (int k = 0; k < 7; k++) {
    float h = fract(vSeed * 57.3 + float(k) * .618);
    float g = fract(vSeed * 91.7 + float(k) * .381);
    vec2 at = vec2((g - .5) * 1.7 * (.2 + t), (1.6 + 2.6 * h) * t * (1. - t));
    vec2 d = (vUv - at) * vec2(1.3, 1.);
    float size = mix(.06, .018, fract(h * 3.7 + g)) * (1. - .4 * t);
    ink += smoothstep(size, size * .3, length(d));
  }
  // 닿는 순간의 물 왕관
  float w = .12 + .75 * t;
  float lip = .34 * t * (1.2 - t) * (vUv.x * vUv.x) / (w * w) + .02;
  float crown = smoothstep(.09, 0., abs(vUv.y - lip)) * smoothstep(w, w * .75, abs(vUv.x)) * (1. - t);
  gl_FragColor = vec4(uGlow * vLight * (ink * (1. - t * t) + crown * .28) * .8, 1.);
}
`;

/** 붙잡힌 물방울 — 둥근 물 속에 하늘과 땅이 거꾸로 비친다 */
const beadVertex = /* glsl */ `
${FALL}
uniform float uThin, uHeld;
varying vec2 vUv;
varying float vLight;
varying vec3 vSide, vUp, vBack;
void main() {
  vec2 here = spot();
  float len = fallLength();
  vec3 at = vec3(here.x, TOP - fallPhase() * (TOP + len), here.y);
  vec4 eye = viewMatrix * vec4(at, 1.);
  float far = length(eye.xyz);
#ifdef CLOSE
  float want = mix(.01, .036, aSeed.w * aSeed.w);
#else
  float want = mix(.02, .052, aSeed.w);
#endif
  float wide = max(want, far * uThin * 1.6);
  // 멈춘 직후에는 물방울이 몇 번 출렁이다 둥글어진다
  float sway = sin(uHeld * mix(17., 26., aSeed.x) + aSeed.z * 6.) * .24 * exp(-uHeld * 2.4) + .04 * sin(uTime * 1.7 + aSeed.y * 40.);
  vUv = position.xy * 2.;
  vec2 shape = vec2(1. - sway, 1. + sway + .25 * (1. - uStill)) * wide;
  eye.xy += position.xy * 2. * shape;
  // 화면 방향을 방의 방향으로 되돌리는 축
  vSide = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vBack = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vLight = fallShown() * uStill * (want * want) / (wide * wide) * step(.02, at.y) * edge(far) * smoothstep(14., 7., far) * smoothstep(.22, .5, far) * uShow;
  gl_Position = vLight < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * eye;
}
`;

const beadFragment = /* glsl */ `
uniform vec3 uGlow, uHorizon;
uniform float uTime;
varying vec2 vUv;
varying float vLight;
varying vec3 vSide, vUp, vBack;
${SKY}
vec3 around(vec3 dir) {
  return dir.y > 0. ? sky(dir) * 3.4 : uHorizon * (.25 + .5 * smoothstep(-.35, 0., dir.y));
}
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 > 1.) discard;
  float z = sqrt(1. - r2);
  vec3 n = vec3(vUv, z);
  // 들어갈 때와 나올 때 두 번 꺾인다
  vec3 in1 = refract(vec3(0., 0., -1.), n, .752);
  vec3 out1 = n + in1 * -2. * dot(n, in1);
  vec3 ray = refract(in1, -out1, 1.33);
  if (dot(ray, ray) < .01) ray = reflect(in1, -out1);
  mat3 turn = mat3(vSide, vUp, vBack);
  float rim = pow(1. - z, 3.);
  vec3 col = around(normalize(turn * ray)) * (1. - rim) + around(normalize(turn * reflect(vec3(0., 0., -1.), n))) * (.06 + rim);
  // 위쪽의 또렷한 반짝임과 아래쪽에 모인 빛
  vec2 g = vUv - vec2(-.34, .42);
  float glint = exp(-dot(g, g) * 38.) * 1.9 + exp(-dot(vUv - vec2(.26, -.52), vUv - vec2(.26, -.52)) * 9.) * .34;
  col += uGlow * (glint + rim * .32);
  gl_FragColor = vec4(col, 1.) * vLight * smoothstep(1., .86, r2);
}
`;

/** 젖은 현무암 바닥 — 패인 곳에는 물이 고여 하늘과 오름이 비치고, 마른 돌은 결을 따라 번들거린다. 가운데로 빗물이 모여 땅속으로 스민다 */
const floorFragment = /* glsl */ `
uniform vec3 uGlow, uHorizon;
uniform vec3 uTouch;
uniform float uTime, uFall, uDense, uShow, uRain;
varying vec3 vWorld;
${SKY}
/** 고인 물 위의 잔 빗방울 자국 — 칸마다 하나씩, 높이의 기울기를 돌려준다 */
vec2 dimple(vec2 p, float seed) {
  vec2 cell = floor(p), f = fract(p) - .5;
  vec3 h = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9))) + seed) * 43758.5453);
  float t = fract(uFall * .9 + h.z);
  vec2 d = f - (h.xy - .5) * .5;
  float r = length(d);
  float w = sin((r - t * .5) * 46.) * smoothstep(.1, 0., abs(r - t * .5)) * (1. - t) * (1. - t);
  return d / max(r, .001) * w;
}
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  vec3 v = eye / far;
  float fog = exp(-far * far * uDense * uDense);
  if (fog < .015) { gl_FragColor = vec4(uHorizon * uShow, 1.); return; }
  float graze = pow(1. - v.y, 5.);
  float r = length(vWorld.xz);
  float near = exp(-far * .16);
  float broad = fbm(vec3(vWorld.xz * .42, 3.));
  float stone = fbm(vec3(vWorld.xz * 2.2, 0.));
  // 현무암의 숨구멍
  float pore = near > .1 ? smoothstep(.62, .78, noise(vec3(vWorld.xz * 26., 1.))) * near : 0.;
  float wet = smoothstep(.5, .4, broad + (stone - .5) * .12 - .35 * exp(-r * r / 9.));
  vec2 bump = (vec2(noise(vec3(vWorld.xz * 7., 5.)), noise(vec3(vWorld.xz * 7., 11.))) - .5) * mix(.5, .02, wet);
#ifndef LITE
  if (wet * near > .03) bump += (dimple(vWorld.xz * 2.3, 0.) + dimple(vWorld.xz * 3.7 + 7., 2.)) * .2 * wet * near * (.3 + .7 * uRain);
#endif
  vec3 back = reflect(-v, normalize(vec3(bump.x, 1., bump.y)));
  back.y = abs(back.y);
  vec3 mirror = sky(normalize(back));
  // 숨골 — 물결이 가운데로 모여든다
  float pool = exp(-r * r / 4.5);
  float gather = .5 + .5 * sin(r * 6.5 + uTime * 1.5 + stone * 2.);
  vec2 d = vWorld.xz - uTouch.xy;
  float tap = smoothstep(.12, 0., abs(length(d) - uTouch.z * 1.4)) * exp(-uTouch.z * 1.1);
  float shine = mix(.1 + .3 * graze + .25 * pow(max(0., 1. - v.y), 3.), .42 + 1.1 * pow(1. - v.y, 3.), wet);
  vec3 col = uHorizon * (.12 + .24 * stone) * (1. - .7 * pore) * (1. - .6 * wet) + mirror * shine * (1. - .5 * pore)
    + uGlow * (graze * (.04 + .06 * uRain) + pool * (.05 + .3 * gather * gather) + tap * .5);
  // 물가의 가는 빛
  col += uGlow * .035 * smoothstep(.5, 0., abs(wet - .5)) * near;
  gl_FragColor = vec4(mix(uHorizon, col, fog) * uShow, 1.);
}
`;

const skyFragment = /* glsl */ `
uniform vec3 uHorizon;
uniform float uTime, uShow, uRain;
varying vec3 vWorld;
${SKY}
void main() {
  vec3 dir = normalize(vWorld);
  // 땅에 가릴 곳은 셈하지 않는다
  if (dir.y < -.03) { gl_FragColor = vec4(uHorizon * uShow * (1.1 - .25 * uRain), 1.); return; }
  gl_FragColor = vec4(mix(uHorizon, sky(dir), smoothstep(-.02, .03, dir.y)) * uShow * (1.1 - .25 * uRain), 1.);
}
`;

const stoneVertex = /* glsl */ `
varying vec3 vWorld, vNormal;
varying float vSeed;
void main() {
  vec4 w = instanceMatrix * vec4(position, 1.);
  vNormal = normalize(mat3(instanceMatrix) * normalize(position));
  vSeed = fract(instanceMatrix[3][0] * 7.7 + instanceMatrix[3][1] * 3.1);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** 돌담의 현무암 — 구멍 숭숭한 결, 하늘을 마주한 젖은 윗면, 틈의 이끼 */
const stoneFragment = /* glsl */ `
uniform vec3 uGlow, uHorizon;
uniform float uDense, uShow;
varying vec3 vWorld, vNormal;
varying float vSeed;
${NOISE}
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  vec3 v = eye / far;
  float near = exp(-far * .09);
  vec3 n = normalize(vNormal + (vec3(noise(vWorld * 9.), noise(vWorld * 9. + 20.), noise(vWorld * 9. + 40.)) - .5) * 1.1);
  float pore = smoothstep(.5, .72, noise(vWorld * 34.)) * near;
  float grain = .7 + .6 * noise(vWorld * 62.) * near;
  float up = max(0., n.y);
  float front = max(0., dot(n, normalize(vec3(0., .35, -1.))));
  float rim = pow(1. - max(0., dot(n, v)), 3.);
  vec3 col = uHorizon * (.3 + .25 * vSeed) * (.35 + 1.7 * up + front) * grain * (1. - .75 * pore);
  // 젖은 윗면을 타고 흐르는 빛
  vec3 h = normalize(v + normalize(vec3(0., .6, -1.)));
  col += uGlow * (pow(max(0., dot(n, h)), 14.) * .2 * (1. - pore) * grain + rim * up * .2);
  col += vec3(.012, .03, .016) * smoothstep(.45, .75, noise(vWorld * 2.6)) * up;
  // 담 아래쪽은 어둠에 잠긴다
  col *= .35 + .65 * smoothstep(0., .8, vWorld.y);
  gl_FragColor = vec4(mix(uHorizon, col, exp(-far * far * uDense * uDense)) * uShow, 1.);
}
`;

/** 담을 두른 억새 — 바람결을 따라 눕고, 이삭 끝에 빛이 맺힌다 */
const reedVertex = /* glsl */ `
attribute vec2 aPlace;
attribute vec4 aSeed;
uniform float uTime, uRain;
varying vec2 vUv;
varying float vFar, vSeed, vLean;
void main() {
  float tall = mix(1.1, 2.3, aSeed.x);
  float up = position.y + .5;
  vec2 toEye = normalize(cameraPosition.xz - aPlace);
  float gust = .5 + .5 * sin(aPlace.x * .21 + aPlace.y * .13 - uTime * .7);
  float sway = (.22 + .5 * gust * gust + .08 * sin(uTime * 2.3 + aSeed.z * 30.)) * (.5 + .5 * uRain) * mix(.6, 1.3, aSeed.y);
  vLean = gust;
  vec3 at = vec3(aPlace.x, up * tall * (1. - .12 * sway), aPlace.y);
  at.xz += vec2(toEye.y, -toEye.x) * position.x * mix(.34, .52, aSeed.y);
  at.xz += normalize(vec2(.85, .5)) * sway * up * up * tall * .55 + (aSeed.zw - .5) * .5 * up * up;
  vUv = vec2(position.x * 2., up);
  vFar = length(cameraPosition - at);
  vSeed = aSeed.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const reedFragment = /* glsl */ `
uniform vec3 uGlow, uHorizon;
uniform float uDense, uShow;
varying vec2 vUv;
varying float vFar, vSeed, vLean;
void main() {
  float soft = .02 + vFar * .004;
  // 가는 줄기와 양옆으로 늘어진 잎 두 장
  float stem = smoothstep(soft, 0., abs(vUv.x) - .025);
  float leaf = max(smoothstep(soft, 0., abs(vUv.x - (vUv.y - .1) * (.9 + vSeed) * .8 * (1.4 - vUv.y)) - .035 * (1. - vUv.y)) * step(vUv.y, .72),
                   smoothstep(soft, 0., abs(vUv.x + (vUv.y - .2) * (1.5 - vSeed) * .9 * (1.3 - vUv.y)) - .035 * (1. - vUv.y)) * step(vUv.y, .66) * step(.2, vUv.y));
  // 이삭 — 한쪽으로 늘어진 털
  float t = (vUv.y - .62) / .38;
  float strand = sin(vUv.y * 97. - abs(vUv.x - t * .16) * 70. + vSeed * 40. + 3. * sin(vUv.x * 23. + vSeed * 90.) + 2. * sin(vUv.y * 31.));
  float hair = mix(.5 + .5 * strand, .5, smoothstep(3., 11., vFar));
  float body = .46 * sin(clamp(t, 0., 1.) * 2.9 + .15) * (1. - .35 * t);
  float plume = step(0., t) * smoothstep(body, 0., abs(vUv.x - t * .16)) * (.4 + .6 * hair);
  float ink = max(max(stem, leaf), plume);
  if (ink < .12) discard;
  vec3 col = uHorizon * (.3 + .6 * vUv.y) + (uGlow * .2 + uHorizon * .6) * plume * (.35 + 1.1 * vLean * vLean);
  float fade = exp(-vFar * vFar * uDense * uDense);
  gl_FragColor = vec4(mix(uHorizon, col, fade) * uShow, min(1., ink) * .92);
}
`;

/** 비 오는 들 — 빗줄기가 빛의 실처럼 내리고, 젖은 바닥에 비치고, 닿은 자리마다 물결이 번진다 */
export class Field {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 220);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly shared: Record<string, { value: unknown }>;
  private readonly touched = new Vector3(0, 0, 99);
  /** 비를 붙잡았을 때만 그리는 물방울 */
  private readonly beads: Mesh[] = [];
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, small: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    this.shared = {
      uTime: { value: 0 }, uFall: { value: 0 }, uStill: { value: 0 }, uHeld: { value: 0 }, uRing: { value: 1 }, uRain: { value: 0.6 }, uDense: { value: DENSE }, uShow: { value: 0 }, uThin: { value: 0.001 }, uTouch: { value: this.touched },
      uGlow: { value: new Vector3(0.72, 0.86, 1) }, uHorizon: { value: new Vector3(...HORIZON) },
    };
    const fog = new Color().setRGB(...HORIZON, SRGBColorSpace);
    this.scene.background = fog;
    this.scene.fog = new FogExp2(fog, DENSE);
    this.build(small);
  }

  private build(small: boolean) {
    const sky = new Mesh(new SphereGeometry(150, 32, 16), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: skyFragment, uniforms: this.shared, side: BackSide, depthWrite: false, fog: false,
    }));
    sky.renderOrder = -3;
    const floor = new Mesh(new CircleGeometry(150, 64), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: floorFragment, uniforms: this.shared, defines: small ? { LITE: 1 } : {}, depthWrite: false,
    }));
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = -2;

    // 빗줄기마다 자리와 씨앗값 — 빗줄기, 바닥에 비친 빗줄기, 물결, 튀는 물, 물방울이 같이 쓴다
    const scatter = (count: number, spot: (i: number) => [number, number], card = new PlaneGeometry(1, 1)) => {
      const place = new Float32Array(count * 2);
      const seed = new Float32Array(count * 4).map(() => Math.random());
      for (let i = 0; i < count; i += 1) place.set(spot(i), i * 2);
      const shape = new InstancedBufferGeometry();
      shape.index = card.index;
      shape.setAttribute('position', card.getAttribute('position'));
      shape.setAttribute('aPlace', new InstancedBufferAttribute(place, 2));
      shape.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
      shape.instanceCount = count;
      return shape;
    };
    const around = (near: number, far: number): [number, number] => {
      const r = Math.sqrt(near * near + (far * far - near * near) * Math.random());
      const a = Math.random() * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    const wide = scatter(small ? 1800 : 4200, () => around(0, SPREAD));
    const close = scatter(small ? 900 : 2400, () => [Math.random() * 13, Math.random() * 13]);
    const wet = (shape: InstancedBufferGeometry, vertexShader: string, fragmentShader: string, more: Record<string, { value: unknown }> = {}, glass = false) => {
      const m = new Mesh(shape, new ShaderMaterial({
        vertexShader, fragmentShader, transparent: true, depthWrite: false, uniforms: { ...this.shared, ...more },
        ...(shape === close ? { defines: { CLOSE: 1 } } : {}),
        // 물방울은 뒤를 가리는 유리, 나머지는 더해지는 빛
        ...(glass ? { blending: NormalBlending, premultipliedAlpha: true } : { blending: AdditiveBlending }),
      }));
      m.frustumCulled = false;
      m.renderOrder = glass ? 2 : 1;
      if (glass) this.beads.push(m);
      this.scene.add(m);
    };
    const reeds = new Mesh(scatter(small ? 700 : 1900, (i) => (i % 4 ? around(16.4, 21) : around(13.6, 15.2)), new PlaneGeometry(1, 1, 1, 6)), new ShaderMaterial({
      vertexShader: reedVertex, fragmentShader: reedFragment, uniforms: this.shared, transparent: true, side: DoubleSide,
    }));
    reeds.frustumCulled = false;
    this.scene.add(sky, floor, this.wall(small), reeds);
    for (const shape of [wide, close]) {
      if (shape === wide) wet(shape, strandVertex, strandFragment, { uFlip: { value: -1 }, uGain: { value: 0.5 } });
      wet(shape, ringVertex, ringFragment);
      wet(shape, splashVertex, splashFragment);
      wet(shape, strandVertex, strandFragment, { uFlip: { value: 1 }, uGain: { value: shape === wide ? 1 : 0.55 } });
      wet(shape, beadVertex, beadFragment, {}, true);
    }
  }

  /** 들을 두른 돌담 — 걸을 수 있는 자리 바깥에, 군데군데 끊겨 있다 */
  private wall(small: boolean) {
    const stones: Matrix4[] = [];
    const turn = new Quaternion();
    const axis = new Vector3();
    const columns = small ? 170 : 240;
    const base = (2 * Math.PI * 15.6) / columns / 2;
    for (let i = 0; i < columns; i += 1) {
      const a = (i / columns) * Math.PI * 2;
      if (Math.sin(a * 3 + 0.6) > 0.72) continue; // 끊긴 자리
      const r = 15.6 + Math.sin(a * 5) * 0.8;
      const rows = 3 + Math.round(Math.random() * 1.4);
      for (let k = 0; k < rows; k += 1) {
        const size = base * (1.05 + Math.random() * 0.5) * (1 - k * 0.08);
        const b = a + ((k % 2) * 0.5 * Math.PI * 2) / columns; // 벽돌처럼 어긋나게 쌓는다
        turn.setFromAxisAngle(axis.set(Math.random(), Math.random(), Math.random()).normalize(), Math.random() * 6.28);
        stones.push(new Matrix4().compose(
          new Vector3(Math.cos(b) * (r + (Math.random() - 0.5) * 0.24), base * 0.7 + k * base * 1.35, Math.sin(b) * (r + (Math.random() - 0.5) * 0.24)),
          turn, new Vector3(size * 1.2, size * 0.92, size * 1.05),
        ));
      }
    }
    // 깎이지 않은 돌 모양 — 같은 꼭짓점은 같은 만큼 들쭉날쭉하게
    const rock = new IcosahedronGeometry(1, 1);
    const at = rock.getAttribute('position');
    for (let i = 0; i < at.count; i += 1) {
      const k = 0.86 + 0.26 * Math.abs(Math.sin(at.getX(i) * 12.9 + at.getY(i) * 78.2 + at.getZ(i) * 37.7));
      at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k);
    }
    const mesh = new InstancedMesh(rock, new ShaderMaterial({ vertexShader: stoneVertex, fragmentShader: stoneFragment, uniforms: this.shared }), stones.length);
    stones.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    return mesh;
  }

  /** 바닥을 누른 자리에서 물결이 번지고 둘레의 비가 밝아진다 */
  touch(x: number, z: number) {
    this.touched.set(x, z, 0);
  }

  set rain(amount: number) {
    this.shared.uRain.value = amount;
  }

  /** 비의 시계와 빠르기. held = 비를 붙잡고 있는 시간(초), 아니면 0 */
  fall(clock: number, rate: number, held: number) {
    const u = this.shared;
    u.uFall.value = clock;
    u.uStill.value = Math.max(0, 1 - rate);
    this.beads.forEach((b) => { b.visible = rate < 1; });
    if (held < (u.uHeld.value as number)) u.uRing.value = 0; // 놓는 순간, 다 번진 물결이 되살아나 보이지 않게
    u.uHeld.value = held;
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 84 : 70;
    this.camera.updateProjectionMatrix();
    this.lens((height * ratio * this.scale) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
  }

  /** 화면 한 점이 1m 앞에서 차지하는 폭의 0.7배 */
  lens(px: number) {
    this.shared.uThin.value = 0.7 / px;
  }

  /** 느린 기기에서는 그리는 크기를 줄인다. 더 줄일 수 없으면 false */
  soften() {
    if (this.scale < 0.55) return false;
    this.scale *= 0.82;
    return true;
  }

  close() {
    const seen = new Set<{ dispose(): void }>();
    this.scene.traverse((o) => {
      if (o instanceof Mesh) {
        seen.add(o.geometry);
        seen.add(o.material as ShaderMaterial);
      }
    });
    seen.forEach((s) => s.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // 여러 번 드나들어도 브라우저의 그래픽 자리를 차지하지 않게
  }

  draw(time: number, dt: number, show = true) {
    const u = this.shared;
    u.uShow.value = Math.min(1, (u.uShow.value as number) + dt / 1.5);
    this.touched.z += dt;
    u.uRing.value = Math.min(1, (u.uRing.value as number) + dt / 0.4);
    if (!show) return;
    u.uTime.value = time;
    this.renderer.render(this.scene, this.camera);
  }
}
