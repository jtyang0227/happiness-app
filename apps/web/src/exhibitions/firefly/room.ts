import {
  AdditiveBlending, BackSide, CircleGeometry, Color, CylinderGeometry, DoubleSide, FogExp2, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, Vector3, Vector4, WebGLRenderer, type BufferGeometry,
} from 'three';
import { NOISE, worldVertex } from '../spring/shaders';
import { GROVE_R, STALKS, type Swarm } from './walk';

/** 멀리 갈수록 밤안개에 잠기는 정도 */
const DENSE = 0.05;
const HORIZON: [number, number, number] = [0.02, 0.05, 0.056];

/** 한꺼번에 깜빡이는 박자 — 반딧불과 대나무에 닿는 빛이 같은 셈을 쓴다 */
const BLINK = /* glsl */ `
uniform float uTime, uSync, uDense, uShow, uTogether;
uniform vec4 uTouch;
uniform vec3 uSwarm;
const float BEAT = 2.6;
/** 빠르게 켜지고 천천히 꺼진다 */
float pulse(float p) { return smoothstep(0., .1, p) * exp(-p * 4.2); }
/** 숲 가운데에서 바깥으로 번지는 빛의 물결. 박자가 다 모이면 숲 전체가 한 번에 켜진다 */
float chorus(vec2 place) {
  float spread = 1. - smoothstep(.72, 1., uSync);
  return pulse(fract(uTime / BEAT - length(place) * .055 * spread));
}
/** 발을 디디거나 누른 자리 — 둘레의 반딧불이 깨어난다 */
float wake(vec2 place) {
  vec2 d = place - uTouch.xy;
  return uTouch.w * exp(-dot(d, d) / 5.) * exp(-uTouch.z * .55);
}
/** 가만히 선 사람 둘레에 모인 반딧불의 박자 */
float hearth() { return mix(.3, pulse(fract(uTime / BEAT)) * 1.3, uTogether); }
/** 모인 빛이 둘레의 줄기와 물에 닿는 정도 */
float company(vec2 place) {
  vec2 d = place - uSwarm.xy;
  return uSwarm.z * uSwarm.z * hearth() * exp(-dot(d, d) / 7.);
}
`;

/** 반딧불 한 마리의 자리와 밝기 — 몸과 빛 꼬리가 같은 셈을 쓴다 */
const FLIGHT = /* glsl */ `
attribute vec3 aHome;
attribute vec4 aSeed;
${BLINK}
uniform float uFlip, uThin, uReach;
float come() {
  float close = 1. - smoothstep(uReach - 2.5, uReach, length(aHome.xz - uSwarm.xy));
  return close * smoothstep(aSeed.w * .6, aSeed.w * .6 + .4, uSwarm.z);
}
vec3 flyAt(float t) {
  vec3 at = aHome + vec3(
    sin(t * (.21 + .2 * aSeed.x) + aSeed.y * 6.28) * .7 + sin(t * .9 + aSeed.z * 6.28) * .08,
    sin(t * (.3 + .2 * aSeed.z) + aSeed.x * 6.28) * .28,
    cos(t * (.19 + .2 * aSeed.y) + aSeed.w * 6.28) * .7);
  at.y += wake(aHome.xz) * .55;
  // 가까이 사는 것부터 하나씩 다가와 사람 둘레를 천천히 돈다
  float turn = aSeed.y * 6.28 + t * mix(.16, .34, aSeed.x) * (aSeed.z < .5 ? -1. : 1.);
  float ring = 1.1 + 2. * aSeed.x + .18 * sin(t * .6 + aSeed.w * 30.);
  at = mix(at, vec3(uSwarm.x + cos(turn) * ring, .5 + 1.9 * aSeed.z + .16 * sin(t * .8 + aSeed.y * 20.), uSwarm.y + sin(turn) * ring), come());
  at.y = max(.03, at.y);
  return at;
}
float flyGlow(float t) {
  // 저마다의 박자로 깜빡이다가, 하나씩 숲의 박자에 들어온다
  float own = pulse(fract(t / mix(1.9, 3.7, aSeed.x) + aSeed.y));
  float joined = smoothstep(aSeed.w - .06, aSeed.w + .06, uSync * 1.12);
  float glow = mix(own * .8, chorus(aHome.xz), joined) + .035 + wake(aHome.xz);
  return mix(glow, mix(own + .25, pulse(fract(t / BEAT)) * 1.4 + .06, uTogether), come());
}
`;

const flyVertex = /* glsl */ `
${FLIGHT}
varying vec2 vUv;
varying float vLight;
void main() {
  vec3 at = flyAt(uTime);
  float glow = flyGlow(uTime);
  // 물에 비친 빛은 잔물결을 따라 흔들린다
  if (uFlip < 0.) at.x += sin(at.z * 5. + uTime * 1.9) * .05 * at.y;
  at.y *= uFlip;
  vec4 eye = viewMatrix * vec4(at, 1.);
  float far = length(eye.xyz);
  float want = .075 + .05 * aSeed.z;
  float wide = max(want, far * uThin * 3.); // 멀어도 점 세 개보다 작아지지 않게, 대신 그만큼 흐리게
  vUv = position.xy * 2.;
  eye.xy += position.xy * wide * 2.;
  vLight = glow * (want * want) / (wide * wide) * smoothstep(.25, .9, far) * exp(-far * far * uDense * uDense * .55) * uShow;
  gl_Position = projectionMatrix * eye;
}
`;

const flyFragment = /* glsl */ `
uniform vec3 uGlow;
uniform float uGain;
varying vec2 vUv;
varying float vLight;
void main() {
  float r2 = dot(vUv, vUv);
  // 가운데 밝은 점과 둘레에 번지는 빛
  vec3 body = mix(uGlow, vec3(1., .96, .62), .75) * exp(-r2 * 60.) * 2.6 + uGlow * (exp(-r2 * 14.) * .8 + exp(-r2 * 4.) * .3);
  gl_FragColor = vec4(body * vLight * (1. - smoothstep(.7, 1., r2)) * uGain, 1.);
}
`;

/** 날아온 길에 남는 빛 꼬리 */
const trailVertex = /* glsl */ `
${FLIGHT}
varying vec2 vUv;
varying float vLight;
void main() {
  float back = position.x + .5;
  vec3 at = flyAt(uTime - back * .5);
  vec3 next = flyAt(uTime - back * .5 - .06);
  at.y *= uFlip;
  next.y *= uFlip;
  vec4 eye = viewMatrix * vec4(at, 1.);
  vec4 way = viewMatrix * vec4(next, 1.);
  vec2 along = normalize(eye.xy - way.xy + 1e-5);
  float far = length(eye.xyz);
  float want = .016;
  float wide = max(want, far * uThin * 1.5);
  eye.xy += vec2(-along.y, along.x) * position.y * 2. * wide * (1. - .7 * back);
  vUv = vec2(back, position.y * 2.);
  // 꼬리는 그 자리를 지날 때의 밝기를 품고 있다
  vLight = flyGlow(uTime - back * .5) * (want / wide) * smoothstep(.3, 1., far) * exp(-far * far * uDense * uDense) * uShow;
  gl_Position = projectionMatrix * eye;
}
`;

const trailFragment = /* glsl */ `
uniform vec3 uGlow;
varying vec2 vUv;
varying float vLight;
void main() {
  float fade = 1. - vUv.x;
  gl_FragColor = vec4(uGlow * vLight * fade * fade * (1. - vUv.y * vUv.y) * .3, 1.);
}
`;

const stalkVertex = /* glsl */ `
attribute vec2 aBase;
attribute vec4 aShape;
uniform float uFlip;
varying vec3 vWorld, vNormal;
varying float vUp, vSeed;
void main() {
  float y = position.y * aShape.x;
  vSeed = fract(aShape.z * 3.7 + aShape.x);
  float thick = aShape.y * (1. - .45 * position.y);
  // 위로 갈수록 조금씩 휜다
  vec2 bend = vec2(cos(aShape.z), sin(aShape.z)) * aShape.w * y * y / aShape.x * 4.;
  vec3 at = vec3(aBase.x + position.x * thick + bend.x, y * uFlip, aBase.y + position.z * thick + bend.y);
  vWorld = at;
  vUp = y;
  vNormal = normalize(vec3(position.x, 0., position.z));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const stalkFragment = /* glsl */ `
${BLINK}
uniform vec3 uGlow, uHorizon, uMoon;
uniform float uFlip, uJoin;
varying vec3 vWorld, vNormal;
varying float vUp, vSeed;
${NOISE}
void main() {
  vec3 n = normalize(vNormal); // 가장자리에서 늘어난 값이 점으로 번쩍이지 않게
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  // 마디 — 일정한 간격으로 가는 테
  float joint = fract(vUp / mix(.36, .56, vSeed) + vSeed);
  float near = exp(-far * .12);
  float knot = smoothstep(.022, .008, joint) + smoothstep(.978, .992, joint);
  // 마디 바로 아래의 흰 가루, 세로로 난 결, 군데군데 핀 이끼
  float bloom = smoothstep(.8, .97, joint) * (1. - knot);
  float a = atan(n.z, n.x);
  float fibre = near > .2 ? noise(vec3(a * 9., vUp * 1.3, vSeed * 30.)) * .6 + noise(vec3(a * 30., vUp * 3., vSeed * 9.)) * .4 : .5;
  float moss = near > .2 ? smoothstep(.52, .78, noise(vec3(a * 1.6 + vSeed * 9., vUp * 3.4, 2.))) * near : 0.;
  vec3 skin = mix(vec3(.026, .075, .04), vec3(.05, .085, .034), vSeed * vSeed);
  vec3 bark = skin * (.6 + .8 * mix(.5, fibre, near)) * (1. - .7 * knot) + vec3(.05, .075, .07) * bloom * near;
  bark = mix(bark, vec3(.05, .07, .05) * (.6 + fibre), moss * .6);
  float rim = pow(1. - abs(dot(normalize(eye), n)), 2.);
  float moon = max(0., dot(n, uMoon)) * .55 + rim * .35;
  // 반딧불 빛이 낮은 데서 올라와 줄기를 물들인다
  float low = exp(-vUp / 2.6);
  float fire = (chorus(vWorld.xz) * uJoin + .05 + wake(vWorld.xz) * 1.4 + company(vWorld.xz)) * low;
  // 둥근 줄기에 길게 맺힌 달빛
  float sheen = pow(max(0., dot(reflect(-normalize(eye), n), uMoon)), 7.) * (.5 + .8 * fibre);
  vec3 col = bark * (.6 + 3.2 * moon) + vec3(.09, .17, .17) * sheen * .5 * exp(-far * .1) + vec3(.04, .09, .1) * moon + uGlow * fire * (.16 + .34 * rim) * (.6 + .8 * fibre) * (1. - .5 * knot);
  // 물 위에 얕게 깔린 안개
  float mist = exp(-vUp * 1.5) * (.35 + .65 * noise(vec3(vWorld.xz * .35, uTime * .06)));
  col = mix(col, uHorizon * 1.5 + vec3(.008, .02, .022), mist * smoothstep(1.5, 9., far) * .75);
  col = mix(uHorizon, col, exp(-far * far * uDense * uDense));
  // 물에 비친 줄기는 낮게 볼수록 또렷하다
  float mirror = uFlip < 0. ? .16 + .5 * pow(1. - abs(eye.y) / far, 3.) : 1.;
  gl_FragColor = vec4(col * uShow, mirror);
}
`;

const leafVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aTurn;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
varying float vSeed;
void main() {
  vUv = position.xy;
  vSeed = aTurn.w;
  float c = cos(aTurn.x), s = sin(aTurn.x);
  // 가지는 비스듬히 누워 있고, 끝이 아래로 처지며 바람에 조금 흔들린다
  float droop = .32 + sin(uTime * .5 + aTurn.w * 40.) * .05;
  vec3 p = vec3(position.x, position.y * cos(aTurn.y) - position.x * position.x * droop, position.y * sin(aTurn.y)) * aTurn.z;
  vec3 at = aAt + vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  vWorld = at;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const leafFragment = /* glsl */ `
uniform vec3 uHorizon, uMoon;
uniform float uDense, uShow;
varying vec2 vUv;
varying vec3 vWorld;
varying float vSeed;
void main() {
  // 가지 하나에서 부채꼴로 뻗은 댓잎 다섯 장
  float leaf = 0., vein = 0.;
  for (int k = 0; k < 5; k++) {
    float a = (float(k) - 2.) * .26 + (vSeed - .5) * .2;
    vec2 q = vec2(vUv.x * cos(a) + vUv.y * sin(a), -vUv.x * sin(a) + vUv.y * cos(a));
    float along = q.x / (.8 + .18 * fract(vSeed * 7. + float(k) * .37));
    float half_ = .058 * pow(sin(clamp(along, 0., 1.) * 3.1416), .8) * (1.15 - .5 * along);
    float on = step(abs(q.y), half_) * step(0., along) * step(along, 1.);
    // 가운데 잎맥과 양쪽으로 접힌 면
    vein = mix(vein, smoothstep(.007, .0, abs(q.y)) + .5 * step(0., q.y), on * step(leaf, .5));
    leaf = max(leaf, on);
  }
  if (leaf < .5) discard;
  float far = length(cameraPosition - vWorld);
  // 달을 등진 잎은 빛이 비쳐 가장자리부터 밝다
  float through = pow(max(0., dot(normalize(vWorld - cameraPosition), uMoon)), 5.);
  vec3 col = vec3(.012, .03, .018) * (.7 + .7 * vein) + vec3(.018, .045, .042) * (.4 + .6 * vSeed) * (.5 + .5 * vein) + vec3(.035, .085, .05) * through * (.5 + .5 * vein);
  gl_FragColor = vec4(mix(uHorizon, col, exp(-far * far * uDense * uDense)) * uShow, 1.);
}
`;

/** 얕은 물이 고인 숲 바닥 — 낮게 볼수록 밤하늘이 비치고, 디딘 자리에서 물결이 번진다 */
const floorFragment = /* glsl */ `
${BLINK}
uniform vec3 uGlow, uHorizon, uMoon;
uniform float uJoin;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  float graze = pow(1. - eye.y / far, 5.);
  float fog = exp(-far * far * uDense * uDense);
  if (fog < .015) { gl_FragColor = vec4(uHorizon * uShow, 1.); return; }
  float moss = fbm(vec3(vWorld.xz * 1.7, 0.));
  float still = fbm(vec3(vWorld.xz * .5, uTime * .08));
  float near = exp(-far * .14);
  vec2 chop = vec2(noise(vec3(vWorld.xz * vec2(3.1, 4.7), uTime * .5)), noise(vec3(vWorld.xz * vec2(4.3, 3.3) + 9., uTime * .45))) - .5;
  vec2 fine = near < .08 ? vec2(0.) : vec2(noise(vec3(vWorld.xz * vec2(13., 19.), uTime * .9)), noise(vec3(vWorld.xz * vec2(17., 12.) + 5., uTime * .8))) - .5;
  vec2 d = vWorld.xz - uTouch.xy;
  float ring = smoothstep(.1, 0., abs(length(d) - uTouch.z * 1.1)) * exp(-uTouch.z * 1.2) * min(1., uTouch.w * 2.);
  float fire = chorus(vWorld.xz) * uJoin + .04 + wake(vWorld.xz) + company(vWorld.xz) * 1.6;
  vec3 back = reflect(-eye / far, normalize(vec3((still - .5) * .14 + (chop.x + fine.x * near) * .13, 1., (moss - .5) * .1 + (chop.y + fine.y * near) * .13)));
  float sheen = pow(max(0., dot(back, uMoon)), 9.) + 2.4 * pow(max(0., dot(back, uMoon)), 70.);
  // 물에 떠 있는 댓잎 — 칸마다 있거나 없다
  vec2 cell = floor(vWorld.xz * 1.5), f = fract(vWorld.xz * 1.5) - .5;
  float pick = hash(vec3(cell, 4.));
  float ang = pick * 40. + .12 * sin(uTime * .4 + pick * 9.);
  f -= (vec2(hash(vec3(cell, 7.)), hash(vec3(cell, 9.))) - .5) * .5;
  f = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * f;
  float blade = .035 * (1. - f.x * f.x * 26.);
  float afloat = step(.5, pick) * smoothstep(blade, blade * .7, abs(f.y)) * step(abs(f.x), .19) * near;
  vec3 col = uHorizon * (.16 + .2 * moss) + vec3(.02, .05, .055) * graze * (.6 + .8 * still) + vec3(.05, .1, .12) * sheen * 1.1
    + uGlow * (fire * (.02 + .06 * graze) + ring * .3);
  col = mix(col, vec3(.02, .036, .022) + vec3(.05, .09, .08) * sheen * .5 + uGlow * fire * .05 + smoothstep(.006, 0., abs(f.y)) * .02, afloat);
  gl_FragColor = vec4(mix(uHorizon, col, exp(-far * far * uDense * uDense)) * uShow, 1.);
}
`;

const skyFragment = /* glsl */ `
uniform vec3 uHorizon, uMoon;
uniform float uTime, uShow;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 dir = normalize(vWorld);
  if (dir.y < -.02) { gl_FragColor = vec4(uHorizon * uShow, 1.); return; } // 물에 가릴 곳
  float haze = fbm(vec3(dir.xz / (abs(dir.y) + .3) * 1.2, uTime * .012));
  // 달은 보이지 않고, 달 있는 쪽 하늘만 밝다 — 방향을 잃지 않게
  float near = max(0., dot(dir, uMoon));
  vec3 col = uHorizon * (.5 + .5 * haze) + vec3(.05, .1, .12) * (pow(near, 6.) * .9 + pow(near, 40.) * 1.2);
  col = mix(col, uHorizon * .3, smoothstep(.3, .95, dir.y) * (1. - pow(near, 6.)));
  gl_FragColor = vec4(mix(uHorizon, col, smoothstep(-.02, .08, dir.y)) * uShow, 1.);
}
`;

/** 물가의 풀 — 한 포기에서 여러 갈래로 휘어 나온다 */
const grassVertex = /* glsl */ `
attribute vec2 aBase;
attribute vec4 aSeed;
${BLINK}
varying vec2 vUv;
varying float vFar, vSeed, vFire;
void main() {
  float up = position.y + .5;
  vec2 side = normalize(cameraPosition.xz - aBase).yx * vec2(1., -1.);
  float size = mix(.35, .95, aSeed.x);
  vec3 at = vec3(aBase.x, up * size, aBase.y);
  at.xz += side * position.x * size * 1.5 + vec2(.05, .03) * sin(uTime * .8 + aSeed.y * 20.) * up * up;
  vUv = vec2(position.x * 2., up);
  vSeed = aSeed.w;
  vFar = length(cameraPosition - at);
  vFire = chorus(aBase) * smoothstep(0., .6, uSync) + company(aBase) * 1.4 + wake(aBase);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const grassFragment = /* glsl */ `
uniform vec3 uGlow, uHorizon;
uniform float uDense, uShow;
varying vec2 vUv;
varying float vFar, vSeed, vFire;
void main() {
  float ink = 0., tip = 0.;
  for (int k = 0; k < 7; k++) {
    float h = fract(vSeed * 37.7 + float(k) * .618);
    float lean = (h - .5) * 2.1;
    float top = .55 + .45 * fract(h * 7.3);
    float x = lean * vUv.y * (.35 + .6 * vUv.y);
    float wide = .042 * (1. - vUv.y / top) * smoothstep(-.1, .3, vUv.y) + .0015 * vFar;
    float on = smoothstep(wide, wide * .4, abs(vUv.x - x)) * step(vUv.y, top);
    tip = max(tip, on * vUv.y / top);
    ink = max(ink, on);
  }
  if (ink < .3) discard;
  vec3 col = vec3(.008, .022, .014) + vec3(.016, .045, .036) * tip + uGlow * vFire * (.05 + .12 * tip);
  // 밑동은 물안개에 잠긴다
  col = mix(col, uHorizon * 1.3, smoothstep(.3, 0., vUv.y) * .8);
  gl_FragColor = vec4(mix(uHorizon, col, exp(-vFar * vFar * uDense * uDense)) * uShow, 1.);
}
`;

/** 우듬지 사이로 비스듬히 내려오는 달빛 */
const shaftVertex = /* glsl */ `
attribute vec2 aBase;
attribute vec4 aSeed;
uniform vec3 uMoon;
varying vec2 vUv;
varying float vSeed, vFar;
void main() {
  float up = position.y + .5;
  vec3 at = vec3(aBase.x, 0., aBase.y) + uMoon / uMoon.y * up * 9.;
  vec2 side = normalize(cameraPosition.xz - at.xz).yx * vec2(1., -1.);
  at.xz += side * position.x * mix(.5, 1.5, aSeed.x) * (1.2 - .5 * up);
  vUv = vec2(position.x * 2., up);
  vSeed = aSeed.w;
  vFar = length(cameraPosition - at);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const shaftFragment = /* glsl */ `
uniform float uTime, uShow;
varying vec2 vUv;
varying float vSeed, vFar;
${NOISE}
void main() {
  float edge = 1. - vUv.x * vUv.x;
  float dust = .4 + .8 * noise(vec3(vUv.x * 2. + vSeed * 9., vUv.y * 5. - uTime * .05, uTime * .07 + vSeed * 20.));
  float light = edge * edge * dust * smoothstep(0., .18, vUv.y) * smoothstep(1., .55, vUv.y) * smoothstep(1., 4., vFar) * smoothstep(24., 10., vFar);
  gl_FragColor = vec4(vec3(.10, .2, .21) * light * .22 * (.6 + .4 * sin(uTime * .13 + vSeed * 30.)) * uShow, 1.);
}
`;

/** 씨앗값이 같으면 늘 같은 숲이 된다 */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** 밤의 대숲 — 반딧불이 저마다 깜빡이다 한 박자로 모이고, 걸음마다 발밑에서 깨어난다 */
export class Grove {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 220);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly shared: Record<string, { value: unknown }>;
  private readonly touched = new Vector4(0, 0, 99, 0);
  private readonly swarmed = new Vector3();
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, small: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    this.shared = {
      uTime: { value: 0 }, uSync: { value: 0 }, uJoin: { value: 0 }, uDense: { value: DENSE }, uShow: { value: 0 }, uThin: { value: 0.001 },
      uTouch: { value: this.touched }, uSwarm: { value: this.swarmed }, uTogether: { value: 0 },
      uReach: { value: small ? 13 : 9 }, // 휴대폰은 반딧불이 절반이라 더 멀리서도 온다
      uGlow: { value: new Vector3(0.74, 1, 0.3) }, uHorizon: { value: new Vector3(...HORIZON) },
      uMoon: { value: new Vector3(0.25, 0.5, -0.83).normalize() },
    };
    const fog = new Color().setRGB(...HORIZON, SRGBColorSpace);
    this.scene.background = fog;
    this.scene.fog = new FogExp2(fog, DENSE);
    this.build(small);
  }

  private instanced(base: BufferGeometry, count: number, attrs: Record<string, [Float32Array, number]>) {
    const shape = new InstancedBufferGeometry();
    shape.index = base.index;
    shape.setAttribute('position', base.getAttribute('position'));
    Object.entries(attrs).forEach(([name, [data, size]]) => shape.setAttribute(name, new InstancedBufferAttribute(data, size)));
    shape.instanceCount = count;
    return shape;
  }

  private build(small: boolean) {
    const rand = dice(20261224);
    const sky = new Mesh(new SphereGeometry(150, 32, 16), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: skyFragment, uniforms: this.shared, side: BackSide, depthWrite: false, fog: false,
    }));
    sky.renderOrder = -3;
    const floor = new Mesh(new CircleGeometry(150, 64), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: floorFragment, uniforms: this.shared, depthWrite: false,
    }));
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = -2;

    // 대나무 줄기 — 걷기 셈과 같은 자리(STALKS)
    const n = STALKS.length;
    const base = new Float32Array(n * 2);
    const form = new Float32Array(n * 4);
    STALKS.forEach((s, i) => {
      base.set([s.x, s.z], i * 2);
      form.set([s.tall, s.thick, s.turn, s.lean], i * 4);
    });
    const pole = new CylinderGeometry(1, 1, 1, small ? 5 : 7, 6, true);
    pole.translate(0, 0.5, 0);
    const poles = this.instanced(pole, n, { aBase: [base, 2], aShape: [form, 4] });
    const stalks = (flip: number) => {
      const m = new Mesh(poles, new ShaderMaterial({
        vertexShader: stalkVertex, fragmentShader: stalkFragment, uniforms: { ...this.shared, uFlip: { value: flip } }, transparent: flip < 0, depthWrite: flip > 0,
      }));
      m.frustumCulled = false;
      m.renderOrder = flip < 0 ? -1 : 0;
      return m;
    };

    // 댓잎 — 줄기 위쪽에 가지마다 한 묶음
    const per = small ? 6 : 11;
    const at = new Float32Array(n * per * 3);
    const turn = new Float32Array(n * per * 4);
    STALKS.forEach((s, i) => {
      for (let k = 0; k < per; k += 1) {
        const j = i * per + k;
        const up = s.tall * (0.42 + 0.58 * rand());
        const a = rand() * Math.PI * 2;
        const lean = s.lean * up * up / s.tall * 4;
        at.set([s.x + Math.cos(s.turn) * lean, up, s.z + Math.sin(s.turn) * lean], j * 3);
        turn.set([a, 0.5 + rand() * 0.9, 0.62 + rand() * 0.6, rand()], j * 4);
      }
    });
    const card = new PlaneGeometry(1, 1);
    card.translate(0.5, 0, 0);
    const leaves = new Mesh(this.instanced(card, n * per, { aAt: [at, 3], aTurn: [turn, 4] }), new ShaderMaterial({
      vertexShader: leafVertex, fragmentShader: leafFragment, uniforms: this.shared, side: DoubleSide,
    }));
    leaves.frustumCulled = false;

    // 반딧불 — 걷는 자리와 그 둘레, 낮은 데에 많다
    const count = small ? 520 : 1100;
    const home = new Float32Array(count * 3);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const r = (GROVE_R + 9) * Math.sqrt(rand());
      const a = rand() * Math.PI * 2;
      home.set([Math.cos(a) * r, 0.25 + 3.4 * rand() ** 1.8, Math.sin(a) * r], i * 3);
      seed.set([rand(), rand(), rand(), rand()], i * 4);
    }
    const dot = this.instanced(new PlaneGeometry(1, 1), count, { aHome: [home, 3], aSeed: [seed, 4] });
    const flies = (flip: number, gain: number) => {
      const m = new Mesh(dot, new ShaderMaterial({
        vertexShader: flyVertex, fragmentShader: flyFragment, transparent: true, blending: AdditiveBlending, depthWrite: false,
        uniforms: { ...this.shared, uFlip: { value: flip }, uGain: { value: gain } },
      }));
      m.frustumCulled = false;
      m.renderOrder = flip < 0 ? -1 : 1;
      return m;
    };
    const trails = new Mesh(this.instanced(new PlaneGeometry(1, 1, 8, 1), count, { aHome: [home, 3], aSeed: [seed, 4] }), new ShaderMaterial({
      vertexShader: trailVertex, fragmentShader: trailFragment, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
      uniforms: { ...this.shared, uFlip: { value: 1 } },
    }));
    trails.frustumCulled = false;
    trails.renderOrder = 1;

    /** 숲에 흩뿌린 판 — 풀과 달빛 */
    const sprinkle = (amount: number, near: number, far: number, card: BufferGeometry) => {
      const at2 = new Float32Array(amount * 2);
      const own = new Float32Array(amount * 4).map(() => rand());
      for (let i = 0; i < amount; i += 1) {
        const r = Math.sqrt(near * near + (far * far - near * near) * rand());
        const a = rand() * Math.PI * 2;
        at2.set([Math.cos(a) * r, Math.sin(a) * r], i * 2);
      }
      return this.instanced(card, amount, { aBase: [at2, 2], aSeed: [own, 4] });
    };
    const grass = new Mesh(sprinkle(small ? 260 : 700, 3.4, 19, new PlaneGeometry(1, 1)), new ShaderMaterial({
      vertexShader: grassVertex, fragmentShader: grassFragment, uniforms: this.shared, side: DoubleSide,
    }));
    grass.frustumCulled = false;
    const shafts = new Mesh(sprinkle(small ? 7 : 14, 2, 15, new PlaneGeometry(1, 1)), new ShaderMaterial({
      vertexShader: shaftVertex, fragmentShader: shaftFragment, uniforms: this.shared, side: DoubleSide, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    shafts.frustumCulled = false;
    this.scene.add(sky, floor, stalks(-1), flies(-1, 0.42), stalks(1), leaves, grass, shafts, trails, flies(1, 1));
  }

  /** 디디거나 누른 자리 — 물결이 번지고 둘레의 반딧불이 깨어 날아오른다 */
  touch(x: number, z: number, _size = 0.26, strength = 0.085) {
    this.touched.set(x, z, 0, Math.min(1.6, strength * 14));
  }

  /** 0 제각각 ~ 1 한꺼번에 */
  set sync(amount: number) {
    this.shared.uSync.value = amount;
    // 박자에 들어온 반딧불의 몫 — 줄기와 바닥에 닿는 빛의 세기
    this.shared.uJoin.value = Math.min(1, amount * 1.12);
  }

  /** 가만히 선 사람에게 모인 정도 */
  set swarm(s: Swarm) {
    this.swarmed.set(s.x, s.z, s.near);
    this.shared.uTogether.value = s.together;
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
    if (!show) return;
    u.uTime.value = time;
    this.renderer.render(this.scene, this.camera);
  }
}
