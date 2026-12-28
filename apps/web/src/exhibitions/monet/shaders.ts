import { NOISE } from '../spring/shaders';

/**
 * 모네의 정원 — 하늘과 나무는 먼저 작은 그림판(uPano)에 색만 그리고, 화면에는 그 색을 떠서 붓질로 얹는다.
 * 연못은 같은 그림판과 원작을 되비춘다. 원작은 빛만 받고 모양은 바뀌지 않는다.
 */
const LIGHT = /* glsl */ `
uniform sampler2D uPano;
uniform vec3 uSunDir, uMoonDir, uZenith, uHorizon, uGlow, uLeaf;
uniform float uTime, uSun, uDay, uShow, uMist, uR;
const float TAU = 6.2831853;

vec2 panoUv(vec3 d) { return vec2(atan(d.z, d.x) / TAU, (asin(clamp(d.y, -1., 1.)) + .1) / 1.6708); }
vec3 pano(vec3 d) { return texture2D(uPano, panoUv(d)).rgb; }

/** n을 향한 면이 받는 빛 — 하늘빛과 해(밤에는 달) */
vec3 daylight(vec3 n) {
  vec3 sky = mix(uHorizon, uZenith, .5 + .5 * n.y) * (.62 + .22 * n.y);
  float key = max(0., dot(n, uSunDir)) * smoothstep(-.06, .08, uSunDir.y);
  return sky + uGlow * (key * 1.05 * uDay + max(0., dot(n, uMoonDir)) * .16 * (1. - uDay));
}

/** 멀수록 물안개에 잠긴다 */
vec3 haze(vec3 col, vec3 world) {
  vec3 d = world - cameraPosition;
  float far = length(d);
  float low = exp(-max(world.y, 0.) * .3);
  float k = 1. - exp(-far * far * (.0006 + .006 * uMist * low));
  return mix(col, pano(normalize(vec3(d.x, .03 * far, d.z))), k);
}

vec3 show(vec3 c) {
  c = 1.1 * max(c, 0.) / (1. + .1 * max(c, 0.));
  return pow(c, vec3(.4545)) * uShow;
}
`;

const HASH = /* glsl */ `
vec4 dice(vec2 p) {
  vec4 q = fract(vec4(p.xyxy) * vec4(.1031, .1030, .0973, .1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
`;

/** 원작 — 띠 한 장에 세 점씩 들어 있다 */
const WORK = /* glsl */ `
uniform sampler2D uDayA, uDayB;
const float ARC = 1.0471976;
vec3 work(float i, vec2 at, vec2 gx, vec2 gy) {
  vec2 uv = vec2((mod(i, 3.) + clamp(at.x, .002, .998)) / 3., clamp(at.y, .002, .998));
  return i < 2.5 ? textureGrad(uDayA, uv, gx, gy).rgb : textureGrad(uDayB, uv, gx, gy).rgb;
}
/** 벽의 한 점이 어느 그림의 어디인지 — xy = 그림 안 자리, z = 그림 번호 */
vec3 hang(vec3 p) {
  float u = (atan(p.z, p.x) + 1.5707963) / ARC;
  float i = floor(u + .5);
  return vec3((u - i) * ARC / (2. * HALF) + .5, (p.y - LOW) / (HIGH - LOW), mod(i + 6., 6.));
}
/** 관람객 앞의 그림이 햇빛을 바로 받는다 */
float sunlit(float i) {
  float away = abs(mod(i - uSun + 3. + 6., 6.) - 3.);
  return smoothstep(1.1, .3, away);
}
vec3 lamp(float i) {
  vec3 sky = mix(uHorizon, uZenith, .4);
  vec3 soft = sky / max(.2, max(sky.r, max(sky.g, sky.b)));
  vec3 warm = uGlow / max(uGlow.r, max(uGlow.g, uGlow.b));
  float on = sunlit(i);
  return mix(soft * mix(.1, .5, uDay), mix(vec3(1.), warm, .3) * mix(.3, 1.08, uDay), on);
}
`;

export const flatVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;

/** 하늘·구름·해와 달·나무 — 색만. 붓질은 dome이 얹는다 */
export const panoFragment = /* glsl */ `
uniform vec3 uSunDir, uMoonDir, uZenith, uHorizon, uGlow, uLeaf;
uniform float uTime, uDay, uMist;
varying vec2 vUv;
${NOISE}
/** 원을 도는 잡음 — 이음매가 없다 */
float ring(float a, float k, float y) { return noise(vec3(cos(a) * k, sin(a) * k, y)); }
void main() {
  float a = vUv.x * 6.2831853;
  float el = vUv.y * 1.6708 - .1;
  vec3 d = vec3(cos(a) * cos(el), sin(el), sin(a) * cos(el));

  vec3 col = mix(uHorizon, uZenith, smoothstep(-.02, .75, el));
  float toSun = max(0., dot(d, uSunDir));
  float up = smoothstep(-.12, .05, uSunDir.y);
  // 해 둘레로 번지는 빛, 지평선을 따라 길게
  col += uGlow * up * (pow(toSun, 7.) * .3 + pow(toSun, 60.) * .7);
  col = mix(col, uGlow * 1.1, up * pow(max(0., dot(normalize(d.xz), normalize(uSunDir.xz))), 5.) * smoothstep(.34, 0., abs(el - .05)) * .45);

  // 구름 — 볕을 마주한 쪽은 밝고 밑은 푸르다
  vec2 flow = d.xz / (max(d.y, 0.) + .22);
  float cloud = fbm(vec3(flow * vec2(1.5, 1.5) + uTime * .008, 3.)) + .35 * (fbm(vec3(flow * 4.2 - uTime * .01, 8.)) - .5);
  float puff = smoothstep(.5, .72, cloud) * smoothstep(.02, .22, el);
  float lit = smoothstep(.5, .85, cloud + .25 * toSun);
  col = mix(col, mix(mix(uZenith, uHorizon, .55) * .92, mix(uHorizon, uGlow, .55) * 1.12, lit), puff * mix(.35, .9, uDay));

  // 달과 별
  float toMoon = dot(d, uMoonDir);
  float night = 1. - uDay;
  col += vec3(.8, .88, 1.) * night * (pow(max(0., toMoon), 90.) * .34 + pow(max(0., toMoon), 9.) * .06);

  // 먼 언덕과 미루나무
  vec3 far_ = mix(uLeaf, uHorizon, .55 + .3 * uMist);
  float hill = .035 + .05 * ring(a, 2.2, 1.);
  col = mix(col, far_, smoothstep(.012, -.012, el - hill));
  float row = a * 22.;
  float own = hash(vec3(floor(row), 3., 7.));
  float slim = abs(fract(row) - .5) * 2.;
  float poplar = step(.35, own) * smoothstep(.45, .7, ring(a, 1.1, 5.)) * (.16 + .16 * own) * sqrt(max(0., 1. - slim * slim * 1.6));
  col = mix(col, mix(uLeaf, uHorizon, .32 + .4 * uMist) * (.8 + .5 * (fract(row) < .5 ? .3 : 1.)), smoothstep(.012, -.01, el - poplar) * step(.01, poplar));

  // 가까운 숲 — 그림 사이마다 버드나무가 솟는다. 달이 뜨는 자리만 비워 둔다
  float gap = (a + 1.5707963) / 1.0471976 - .5;
  float at = floor(gap + .5);
  float which = mod(at + 6., 6.);
  float crown = exp(-pow((gap - at) * 3.1, 2.));
  float tall = which > 4.5 ? .02 : which > 1.5 && which < 2.5 ? .34 : .56;
  float leafy = ring(a, 9., el * 7.) * .5 + ring(a, 26., el * 17.) * .3 + ring(a, 60., el * 30.) * .2;
  float edge = .07 + .1 * ring(a, 4., 9.) + crown * tall + (leafy - .5) * (.1 + .22 * crown);
  float bush = smoothstep(.02, -.02, el - edge);
  // 잎 덩이마다 볕과 그늘
  float side = .5 + .5 * dot(normalize(d.xz), normalize(uSunDir.xz));
  float clump = ring(a, 14., el * 9. + 40.);
  // 그늘은 푸르고 볕 든 잎은 누렇다 — 한 나무에도 여러 초록
  float hue = ring(a, 5., el * 4. + 70.);
  vec3 shade = uLeaf * vec3(.3, .36, .5) + uZenith * .06;
  vec3 light = uLeaf * mix(vec3(.8, .95, .7), vec3(1.25, 1.08, .55), hue) + uGlow * uDay * .1 * side;
  vec3 green = mix(shade, light, smoothstep(.32, .72, clump * .75 + leafy * .35));
  green += uGlow * uDay * .16 * smoothstep(.66, .82, clump + .1 * side);
  green = mix(green, uHorizon, .55 * uMist * exp(-max(el, 0.) * 4.));
  col = mix(col, green, bush);
  // 물가의 안개
  col = mix(col, mix(uHorizon, uGlow, .15), exp(-max(el, 0.) * 18.) * (.08 + .7 * uMist));
  gl_FragColor = vec4(col, 1.);
}
`;

export const domeVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.);
}
`;

/** 하늘과 숲을 붓질로 — 큰 붓 위에 작은 붓. 붓 자국마다 색을 하나씩 떠 온다 */
export const domeFragment = /* glsl */ `
varying vec3 vDir;
${LIGHT}${NOISE}${HASH}
vec3 at(vec2 p) { return texture2D(uPano, vec2(p.x / TAU, (p.y + .1) / 1.6708)).rgb; }
void paint(inout vec3 col, vec2 p, float size, float seed, float cover) {
  vec2 g = p / size;
  vec2 cell = floor(g);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = cell + vec2(float(x), float(y));
    // 한 바퀴를 돌아도 같은 붓 자국이 되게
    vec2 id = vec2(mod(c.x, floor(TAU / size + .5)), c.y);
    vec4 h = dice(id + seed);
    if (h.w > cover) continue;
    vec2 mid = (c + .5 + (h.xy - .5) * .9) * size;
    vec2 d = (p - mid) / size;
    float len = mix(.62, 1.05, h.z), wide = mix(.17, .3, h.x);
    if (dot(d, d) > len * len * 1.5) continue; // 닿지 않는 붓은 셈하지 않는다
    vec3 ink = at(mid);
    // 하늘은 바람결을 따라 눕고, 잎은 아래로 늘어진다
    float green = smoothstep(.0, .06, ink.g - ink.b + .02) * smoothstep(1.1, .2, mid.y);
    float turn = mix(sin(mid.x * 3. + sin(mid.y * 5. + seed) * 1.6) * .7 + .2, 1.45 + (h.z - .5) * 1.1, green);
    d = vec2(d.x * cos(turn) + d.y * sin(turn), -d.x * sin(turn) + d.y * cos(turn));
    if (abs(d.y) > wide * 1.35) continue;
    float bristle = noise(vec3(d.y * 34. + h.y * 90., d.x * 3.5, h.z * 50.));
    float body = smoothstep(1., .72, length(vec2(d.x / len, d.y / wide)) + (bristle - .5) * .45);
    ink *= .88 + .24 * h.y;
    ink += (vec3(h.x, h.y, h.z) - .5) * .07 * (ink + .05);
    // 두껍게 얹힌 물감의 결
    ink *= 1. + (bristle - .5) * .26 + .1 * smoothstep(.35, 1., d.y / wide);
    col = mix(col, ink, body * .92);
  }
}
void main() {
  vec3 d = normalize(vDir);
  float el = asin(d.y);
  if (el < -.05) { gl_FragColor = vec4(show(uHorizon), 1.); return; }
  float a = atan(d.z, d.x);
  if (a < 0.) a += TAU;
  vec2 p = vec2(a, el);
  vec3 col = at(p);
#ifndef LITE
  paint(col, p, TAU / 84., 3., 1.);
#endif
  paint(col, p, TAU / 170., 17., .95);
  paint(col, p, TAU / 330., 41., mix(.35, .8, smoothstep(.75, .1, el)));
  // 해와 달 — 둥글게 여러 번 문지른 물감
  float rub = noise(vec3(d * 90.)) * .5 + noise(vec3(d * 34.)) * .5;
  float moon = smoothstep(.9982, .9988, dot(d, uMoonDir) + (rub - .5) * .0007) * (1. - uDay);
  col = mix(col, vec3(1.05, 1.06, .98) * (.82 + .32 * rub), moon);
  float sunDisc = smoothstep(.9985, .999, dot(d, uSunDir) + (rub - .5) * .0007) * uDay * smoothstep(-.06, .02, uSunDir.y);
  col = mix(col, uGlow * (1.15 + .35 * rub) + .12, sunDisc);
  // 별은 한 번씩 찍은 흰 점
  vec2 s = p * 46.;
  vec4 h = dice(floor(s) + 7.);
  float star = step(.93, h.x) * smoothstep(.16 + .16 * h.y, .05, length(fract(s) - .5 - (h.zw - .5) * .5)) * smoothstep(.12, .4, el);
  col += vec3(.8, .87, 1.) * star * (1. - uDay) * (.45 + .4 * sin(uTime * mix(.6, 2., h.z) + h.w * 30.)) * smoothstep(.3, .05, dot(at(p), vec3(.5)));
  gl_FragColor = vec4(show(col), 1.);
}
`;

export const worldUv = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** 원작이 걸린 자리 — 볕이 비스듬히 스치면 붓 자국이 도드라진다. 색과 모양은 그대로다 */
export const canvasFragment = /* glsl */ `
varying vec3 vWorld;
uniform sampler2D uWater;
${LIGHT}${NOISE}${WORK}
float luma(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
void main() {
  vec3 h = hang(vWorld);
  vec3 dx = dFdx(vWorld), dy = dFdy(vWorld);
  float r2 = dot(vWorld.xz, vWorld.xz);
  float wide = 2. * HALF * 3.;
  vec2 gx = vec2((vWorld.x * dx.z - vWorld.z * dx.x) / r2 / wide, dx.y / (HIGH - LOW));
  vec2 gy = vec2((vWorld.x * dy.z - vWorld.z * dy.x) / r2 / wide, dy.y / (HIGH - LOW));
  float far = length(vWorld - cameraPosition);
  vec3 in_ = normalize(vec3(-vWorld.x, 0., -vWorld.z));
  vec3 side = vec3(in_.z, 0., -in_.x); // 그림의 오른쪽

  // 가장자리 — 금빛 가는 틀
  vec2 rim = vec2(abs(h.x - .5) - .5, abs(h.y - .5) - .5) * vec2(2. * HALF * uR, HIGH - LOW);
  float out_ = max(rim.x, rim.y);
  if (out_ > 0.) {
    float t = out_ / .07;
    float grain = noise(vWorld * vec3(20., 60., 20.));
    vec3 n = normalize(in_ + (rim.y > rim.x ? vec3(0., sign(h.y - .5), 0.) : side * sign(h.x - .5)) * (t - .4) * 1.4);
    vec3 gold = vec3(.42, .29, .12) * (.55 + .6 * grain);
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 col = gold * daylight(n) + gold * pano(reflect(-v, n)) * .8;
    gl_FragColor = vec4(show(haze(col, vWorld)), 1.);
    return;
  }

  vec3 c = work(h.z, h.xy, gx, gy);
  // 물감의 두께를 밝기에서 읽는다
  vec2 e = max(vec2(1.4 / 1365., 1.4 / 1130.), vec2(length(gx) * 3., length(gy)) * .8);
  float near = exp(-far * .16);
  float hx = luma(work(h.z, h.xy + vec2(e.x, 0.), gx, gy)) - luma(work(h.z, h.xy - vec2(e.x, 0.), gx, gy));
  float hy = luma(work(h.z, h.xy + vec2(0., e.y), gx, gy)) - luma(work(h.z, h.xy - vec2(0., e.y), gx, gy));
  float weave = (noise(vec3(h.xy * vec2(1400., 40.), 1.)) + noise(vec3(h.xy * vec2(40., 1200.), 2.)) - 1.) * exp(-far * .8);
  vec3 toSun = uDay > .5 ? uSunDir : uMoonDir;
  vec2 rake = vec2(dot(toSun, side), toSun.y) * 1.2;
  float relief = clamp(-dot(vec2(hx, hy), rake) * 2.6, -.3, .45) * (.35 + .65 * near) * mix(.4, 1., sunlit(h.z)) + weave * .1;
  vec3 col = c * lamp(h.z) * (1. + relief);
  // 도드라진 붓 자국에 맺힌 기름의 윤기
  col += uGlow * smoothstep(.12, .5, relief) * .1 * sunlit(h.z) * near;

  // 연못에서 튀어 오른 빛이 아래쪽에서 일렁인다
  vec2 q = vWorld.xz * mix(.95, .6, h.y) / (2. * uR) + .5;
  float ripple = texture2D(uWater, q + vec2(.012, 0.)).r + texture2D(uWater, q - vec2(.012, 0.)).r - 2. * texture2D(uWater, q).r;
  float wavy = pow(noise(vec3(h.xy * vec2(9., 14.) + noise(vec3(h.xy * 6., uTime * .3)) * 2., uTime * .5)), 4.);
  col += uGlow * (clamp(ripple * 1.6, 0., .3) + wavy * .16) * smoothstep(.42, 0., h.y) * sunlit(h.z) * (.25 + .75 * uDay) * .6;
  gl_FragColor = vec4(show(haze(col, vWorld)), 1.);
}
`;

/** 연못 — 하늘과 숲과 그림이 붓질처럼 끊겨 비친다 */
export const pondFragment = /* glsl */ `
varying vec3 vWorld;
uniform sampler2D uWater;
${LIGHT}${NOISE}${HASH}${WORK}
/** 물 위의 가로 붓질 — 한 붓 안에서는 비치는 쪽이 같다. xy = 기울기, z = 밝기, w = 붓이 닿은 정도 */
vec4 dab(vec2 q, float seed) {
  q.x += .5 * mod(floor(q.y), 2.);
  vec2 cell = floor(q);
  vec4 h = dice(cell + seed);
  vec2 d = fract(q) - .5 - (h.xy - .5) * .3;
  float on = smoothstep(1., .55, length(d / vec2(.52, .44)) + (noise(vec3(q * vec2(3., 16.), seed)) - .5) * .5);
  return vec4(h.zw - .5, h.x, on);
}
float rippleAt(vec2 p) { return texture2D(uWater, p / (2. * uR) + .5).r; }
void main() {
  vec2 p = vWorld.xz;
  vec3 eye = vWorld - cameraPosition;
  float far = length(eye);
  eye /= far;
  float r = length(p);
  float inside = smoothstep(uR * .98, uR * .9, r);
  const float e = .07;
  vec2 wave = vec2(rippleAt(p + vec2(e, 0.)) - rippleAt(p - vec2(e, 0.)), rippleAt(p + vec2(0., e)) - rippleAt(p - vec2(0., e))) * inside;
  // 잔물결 — 가까이는 잘고, 멀리는 가로로 길게
  float near = exp(-far * .12);
  vec2 chop = vec2(noise(vec3(p * 1.7, uTime * .35)), noise(vec3(p * 1.7 + 40., uTime * .33))) - .5;
  chop += (vec2(noise(vec3(p * 6.5, uTime * .8)), noise(vec3(p * 6.5 + 20., uTime * .75))) - .5) * .5;
  // 보는 쪽을 가로질러 눕는 붓질 두 겹
  vec2 look = normalize(p - cameraPosition.xz);
  vec2 q = vec2(dot(p, vec2(-look.y, look.x)), far);
  float big = 1. + .1 * far;
  vec4 d1 = dab((q + vec2(uTime * .05, 0.)) / (vec2(.62, .13) * big), 3.);
  vec4 d2 = dab((q - vec2(uTime * .04, .06)) / (vec2(.36, .075) * big), 9.);
  vec2 touch_ = mix(d1.xy * d1.w, d2.xy, d2.w * .8);
  vec3 n = normalize(vec3(-wave.x * 2.2 + chop.x * .045 + touch_.x * .05, 1., -wave.y * 2.2 + chop.y * .045 + touch_.y * .09));

  vec3 ray = reflect(eye, n);
  ray.y = max(ray.y, .015);
  ray = normalize(ray);
  vec3 seen = pano(ray);
  float hidden = 0.; // 그림에 가려 해가 비치지 않는 물
  // 그림에 닿는 빛
  float a = dot(ray.xz, ray.xz), b = dot(p, ray.xz), c = r * r - uR * uR;
  if (c < 0.) {
    float t = (-b + sqrt(b * b - a * c)) / max(a, 1e-5);
    vec3 hit = vec3(p.x + ray.x * t, ray.y * t, p.y + ray.z * t);
    vec3 h = hang(hit);
    vec2 edge = smoothstep(vec2(0.), vec2(.012), h.xy) * smoothstep(vec2(1.), vec2(.988), h.xy);
    float on = edge.x * edge.y;
    if (on > 0.) {
      float blur = (.0016 + .0007 * far + .0012 * t);
      vec3 art = work(h.z, h.xy, vec2(blur, 0.), vec2(0., blur * 2.4)) * lamp(h.z);
      seen = mix(seen, art, on);
      hidden = on;
    }
  }
  float facing = clamp(-dot(eye, n), 0., 1.);
  float mirror = mix(.3, .97, pow(1. - facing, 2.6));

  // 물속 — 이끼 낀 바닥과 햇살 그물
  float bed = noise(vec3(p * .9 + eye.xz * .5, 2.)) * .65 + noise(vec3(p * 2.1 + eye.xz, 5.)) * .35;
  vec3 deep = mix(vec3(.006, .035, .05), vec3(.02, .075, .05), bed) * (uZenith + uHorizon) * 1.1;
  if (near > .15) {
  float net = 1. - abs(noise(vec3(p * 3.1 + chop * 1.5, uTime * .4)) * 2. - 1.);
  float net2 = 1. - abs(noise(vec3(p * 2.3 - chop * 1.5 + 9., uTime * .35)) * 2. - 1.);
  deep += uGlow * uDay * pow(net * net2, 5.) * .16 * smoothstep(.05, .6, uSunDir.y) * near;
  }
  vec3 col = mix(deep, seen, mirror);
  col *= 1. + (mix(d1.z * d1.w, d2.z, d2.w) - .4) * .2;

  // 해와 달이 물결에 부서진다
  vec3 fine = normalize(vec3(n.x + (noise(vec3(p * 15., uTime * 1.6)) - .5) * .16, 1., n.z + (noise(vec3(p * 15. + 30., uTime * 1.5)) - .5) * .16));
  vec3 back = reflect(eye, fine);
  float open_ = 1. - .9 * hidden;
  col += uGlow * uDay * smoothstep(-.02, .1, uSunDir.y) * open_ * (pow(max(0., dot(back, uSunDir)), 420.) * 5. + pow(max(0., dot(back, uSunDir)), 40.) * .22);
  col += vec3(.75, .85, 1.) * (1. - uDay) * open_ * (pow(max(0., dot(back, uMoonDir)), 300.) * 1.6 + pow(max(0., dot(back, uMoonDir)), 24.) * .08);
  col += uGlow * clamp((wave.x + wave.y) * .5, 0., .25) * (.3 + .7 * uDay);
  col = mix(col, pano(normalize(vec3(eye.x, .015, eye.z))), smoothstep(14., 42., far));
  gl_FragColor = vec4(show(haze(col, vWorld)), 1.);
}
`;

/** 연잎 — 걸으면 비켜나고, 물결을 따라 오르내린다 */
export const padVertex = /* glsl */ `
attribute vec4 aPad; // xz, 크기, 돌림
attribute vec4 aSeed;
uniform sampler2D uWater;
uniform float uTime, uR;
uniform vec2 uMe;
varying vec3 vWorld;
varying vec2 vAt;
varying vec4 vSeed;
void main() {
  vec2 at = aPad.xy + vec2(sin(uTime * .13 + aSeed.x * 40.), cos(uTime * .11 + aSeed.y * 40.)) * .07;
  vec2 away = at - uMe;
  float d = length(away) + 1e-3;
  at += away / d * .85 * exp(-d * d * 1.1);
  float turn = aPad.w + (aSeed.z - .5) * .5 * sin(uTime * .09 + aSeed.w * 9.);
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xz * aPad.z;
  vec2 uv = (at + q) / (2. * uR) + .5;
  float swell = length(at) < uR * .93 ? texture2D(uWater, uv).r * .14 : 0.;
  vAt = position.xz;
  vSeed = aSeed;
  float edge = dot(position.xz, position.xz);
  // 가장자리가 살짝 말려 올라간다
  float curl = edge * edge * (.05 + .1 * aSeed.x) * (.6 + .4 * sin(atan(position.z, position.x) * 3. + aSeed.y * 20.));
  vWorld = vec3(at.x + q.x, .012 + .012 * aSeed.w + swell + curl * aPad.z, at.y + q.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`;

export const padFragment = /* glsl */ `
varying vec3 vWorld;
varying vec2 vAt;
varying vec4 vSeed;
${LIGHT}${NOISE}
void main() {
  float r = length(vAt);
  float a = atan(vAt.y, vAt.x);
  float vein = smoothstep(.09, 0., abs(sin(a * 6.5)) * r) * smoothstep(1., .2, r);
  // 가운데에서 바깥으로 그은 붓질
  float dab = noise(vec3(a * 5., r * 2.2, vSeed.x * 60.)) * .6 + noise(vec3(vAt * 9., vSeed.y * 50.)) * .4;
  vec3 base = mix(vec3(.09, .24, .10), vec3(.22, .34, .10), vSeed.x);
  base = mix(base, vec3(.26, .12, .12), smoothstep(.72, .95, vSeed.y) * .75);
  base = mix(base, vec3(.12, .27, .26), smoothstep(.6, .95, vSeed.z) * .6);
  base *= .55 + .95 * dab;
  base = mix(base, base * 1.5 + .02, vein * .5);
  base = mix(base, vec3(.42, .3, .2), smoothstep(.86, 1., r) * .4);
  vec3 eye = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vec3((dab - .5) * .35 + vAt.x * .12, 1., (noise(vec3(vAt * 7. + 20., vSeed.x * 50.)) - .5) * .35 + vAt.y * .12));
  vec3 col = base * daylight(n) * 1.25;
  float graze = pow(1. - max(0., dot(eye, n)), 3.);
  col += pano(reflect(-eye, n)) * (.05 + .42 * graze);
  // 젖은 잎의 반짝임
  col += uGlow * pow(max(0., dot(reflect(-eye, n), uSunDir)), 26.) * .55 * uDay;
  gl_FragColor = vec4(show(haze(col, vWorld)), 1.);
}
`;

/** 수련꽃 — 아침에 벌어지고 저녁에 오므린다 */
export const bloomVertex = /* glsl */ `
attribute vec3 aPetal; // 겹(0 바깥 ~ 1 안), 방향, 꽃잎을 따라 0~1
attribute vec4 aPad;
attribute vec4 aSeed;
uniform sampler2D uWater;
uniform float uTime, uR, uBloom;
uniform vec2 uMe;
varying vec3 vWorld, vNormal;
varying vec3 vPetal;
varying vec4 vSeed;
void main() {
  vec2 at = aPad.xy + vec2(sin(uTime * .13 + aSeed.x * 40.), cos(uTime * .11 + aSeed.y * 40.)) * .07;
  vec2 away = at - uMe;
  float d = length(away) + 1e-3;
  at += away / d * .85 * exp(-d * d * 1.1);
  float open = clamp(uBloom * 1.25 - aSeed.z * .25, 0., 1.);
  float along = aPetal.z;
  // 겹마다 눕는 각이 다르고, 끝으로 갈수록 안으로 굽는다
  float lean = mix(mix(.16, .1, aPetal.x), mix(1.25, .42, aPetal.x), open);
  float bend = lean - along * mix(.1, .5, open) * .6;
  float across = position.x * sin(pow(along, .75) * 3.0) * mix(.34, .24, aPetal.x);
  vec2 rise = vec2(sin(bend), cos(bend)) * along * mix(1., .74, aPetal.x);
  float ca = cos(aPetal.y), sa = sin(aPetal.y);
  vec3 p = vec3(ca * rise.x - sa * across, rise.y + across * across * 1.2, sa * rise.x + ca * across) * aPad.z;
  vNormal = normalize(vec3(-ca * cos(bend), sin(bend) + .25, -sa * cos(bend)) + vec3(-sa, 0., ca) * position.x * .5);
  float swell = length(at) < uR * .93 ? texture2D(uWater, at / (2. * uR) + .5).r * .14 : 0.;
  vPetal = vec3(aPetal.x, position.x, along);
  vSeed = aSeed;
  vWorld = vec3(at.x, .045 + swell, at.y) + p;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`;

export const bloomFragment = /* glsl */ `
varying vec3 vWorld, vNormal, vPetal;
varying vec4 vSeed;
${LIGHT}${NOISE}
void main() {
  vec3 tip = mix(vec3(.93, .88, .86), vec3(.86, .34, .46), smoothstep(.35, .75, vSeed.x));
  tip = mix(tip, vec3(.9, .82, .5), step(.88, vSeed.y));
  vec3 heart = mix(tip, vec3(.72, .14, .26), smoothstep(.35, .75, vSeed.x) * .8);
  float streak = noise(vec3(vPetal.y * 5., vPetal.z * 2., vSeed.w * 40.));
  vec3 base = mix(heart, tip, smoothstep(.1, .85, vPetal.z)) * (.76 + .42 * streak);
  // 가장 안쪽 겹의 밑동은 노란 꽃술
  base = mix(base, vec3(.95, .62, .12), smoothstep(.75, 1., vPetal.x) * smoothstep(.75, .3, vPetal.z));
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  // 얇은 꽃잎은 뒤에서 온 볕도 비친다
  float through = max(0., dot(normalize(vWorld - cameraPosition), uSunDir));
  vec3 col = base * (daylight(n) * .85 + daylight(-n) * .3 + uGlow * uDay * pow(through, 3.) * .5);
  gl_FragColor = vec4(show(haze(col, vWorld)), 1.);
}
`;

/** 늘어진 버들가지 */
export const willowVertex = /* glsl */ `
attribute vec4 aPad; // xz, 길이, 꼭대기
attribute vec4 aSeed;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vSeed;
void main() {
  float down = .5 - position.y;
  vec2 side = normalize(cameraPosition.xz - aPad.xy).yx * vec2(1., -1.);
  float sway = (sin(uTime * .55 + aPad.x * .8 + aSeed.x * 3.) * .28 + sin(uTime * 1.3 + aSeed.y * 20.) * .07) * down * down;
  vec3 at = vec3(aPad.x, aPad.w - down * aPad.z, aPad.y);
  at.xz += side * (position.x * .72 + sway) + (aSeed.zw - .5) * down * .3;
  vUv = vec2(position.x + .5, down);
  vSeed = aSeed;
  vWorld = at;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

export const willowFragment = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vSeed;
${LIGHT}${NOISE}${HASH}
void main() {
  float ink = 0.;
  vec3 col = vec3(0.);
  for (int k = 0; k < 3; k++) {
    float f = float(k);
    vec4 h = dice(vec2(floor(vSeed.x * 900.), f));
    float x = (.2 + .3 * f + (h.x - .5) * .18) + sin(vUv.y * (3. + 3. * h.y) + h.z * 6.) * .05;
    if (vUv.y > .72 + .28 * h.w || abs(vUv.x - x) > .26) continue;
    float stem = smoothstep(.009, .003, abs(vUv.x - x));
    // 가는 잎이 가지 양쪽으로 번갈아 아래를 향해 늘어진다
    float n = 30. + 8. * h.y;
    float leaf = 0.;
    vec4 l = vec4(0.);
    for (int m = 0; m < 2; m++) {
      float row = vUv.y * n - float(m);
      float id = floor(row);
      vec4 q = dice(vec2(id, h.x * 700. + f));
      float dir = q.y < .5 ? -1. : 1.;
      vec2 d = vec2((vUv.x - x) * dir, (row - id + float(m)) * .19);
      float c = .22 + .6 * q.z, z = sqrt(1. - c * c);
      d = vec2(d.x * c + d.y * z, -d.x * z + d.y * c);
      float one = smoothstep(1., .8, length(vec2((d.x - .13) / (.08 + .07 * q.x), d.y / mix(.014, .024, q.y)))) * step(q.w, .86);
      if (one > leaf) { leaf = one; l = q; }
    }
    float on = max(stem * .8, leaf * step(l.w, .93));
    if (on > ink) {
      ink = on;
      vec3 side = normalize(vec3(cameraPosition.x - vWorld.x, .5, cameraPosition.z - vWorld.z));
      float through = max(0., dot(-side, uSunDir));
      vec3 base = mix(uLeaf * vec3(.42, .5, .55), uLeaf * vec3(1.35, 1.3, .8) + vec3(.03, .035, .0) * uDay, l.y);
      col = base * (.5 + .55 * uDay + .3 * l.z) + uGlow * uDay * (.1 * l.x + .3 * through * l.y);
    }
  }
  if (ink < .4) discard;
  gl_FragColor = vec4(show(haze(col, vWorld)), 1.);
}
`;

/** 물가의 갈대와 붓꽃 */
export const irisVertex = /* glsl */ `
attribute vec4 aPad; // xz, 키, 붓꽃이면 1
attribute vec4 aSeed;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vSeed;
varying float vBloom;
void main() {
  float up = position.y + .5;
  vec2 side = normalize(cameraPosition.xz - aPad.xy).yx * vec2(1., -1.);
  vec3 at = vec3(aPad.x, up * aPad.z, aPad.y);
  at.xz += side * position.x * max(aPad.z, .5) * .95 + vec2(.06, .04) * sin(uTime * .9 + aSeed.x * 20. + aPad.x) * up * up;
  vUv = vec2(position.x * 2., up);
  vSeed = aSeed;
  vBloom = aPad.w;
  vWorld = at;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

export const irisFragment = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec4 vSeed;
varying float vBloom;
${LIGHT}${NOISE}${HASH}
void main() {
  float ink = 0.;
  vec3 base = vec3(0.);
  for (int k = 0; k < 8; k++) {
    vec4 h = dice(vec2(floor(vSeed.x * 900.) + 3., float(k)));
    float top = .5 + .5 * h.y;
    float lean = (h.x - .5) * 1.7;
    float x = lean * vUv.y * (.4 + .65 * vUv.y) + (h.z - .5) * .07;
    float wide = .04 * (1. - vUv.y / top) * smoothstep(-.12, .28, vUv.y) + .005;
    if (vUv.y < top && abs(vUv.x - x) < wide) {
      ink = 1.;
      base = mix(uLeaf * .4, uLeaf * 1.3, h.w) * (.45 + .75 * vUv.y) + uGlow * uDay * .1 * step(vUv.x, x) * vUv.y;
    }
    // 붓꽃 — 보랏빛 꽃잎 석 점
    if (vBloom > .5 && k < 4) {
      float ty = .62 + .3 * h.y;
      vec2 c = vUv - vec2(lean * ty * (.4 + .65 * ty) + (h.z - .5) * .07, ty);
      for (int j = 0; j < 3; j++) {
        float a = (float(j) - 1.) * 1.15 + (h.w - .5) * .5;
        vec2 d = vec2(c.x * cos(a) + c.y * sin(a), -c.x * sin(a) + c.y * cos(a));
        if (length(vec2(d.x / .042, (d.y - .045) / .062)) < 1.) {
          ink = 1.;
          vec3 violet = mix(vec3(.2, .12, .5), vec3(.42, .3, .72), h.x);
          base = violet * (daylight(vec3(0., 1., 0.)) * (.55 + 9. * d.y)) + vec3(.7, .5, .1) * smoothstep(.02, .0, length(d)) * uDay;
        }
      }
    }
  }
  if (ink < .5) discard;
  base = mix(base, pano(normalize(vec3(vWorld.x - cameraPosition.x, .4, vWorld.z - cameraPosition.z))) * .5, smoothstep(.2, 0., vUv.y) * .6);
  gl_FragColor = vec4(show(haze(base, vWorld)), 1.);
}
`;

/** 연못 건너 초록 다리 */
export const bridgeVertex = /* glsl */ `
varying vec3 vWorld, vNormal;
void main() {
  vec4 w = instanceMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  vNormal = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))));
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const bridgeFragment = /* glsl */ `
varying vec3 vWorld, vNormal;
${LIGHT}${NOISE}
void main() {
  float dab = noise(vWorld * vec3(7., 11., 7.)) * .6 + noise(vWorld * 23.) * .4;
  vec3 base = mix(vec3(.05, .2, .19), vec3(.16, .38, .26), smoothstep(.3, .7, dab));
  vec3 col = base * daylight(normalize(vNormal)) * 1.3 * (.8 + .4 * dab);
  gl_FragColor = vec4(show(haze(col, vWorld)), 1.);
}
`;

/** 관람객 앞의 그림에서 떨어져 나온 붓질 — 떠올랐다가 연못에 내려앉아 녹는다 */
export const strokeVertex = /* glsl */ `
attribute vec4 aSeed;
attribute float aWork;
uniform float uTime, uSun, uDay, uR;
uniform vec3 uGlow;
uniform sampler2D uDayA, uDayB;
varying vec2 vUv;
varying vec3 vInk, vWorld, vLamp;
varying float vSolid, vOwn;
void main() {
  vec3 warm = uGlow / max(uGlow.r, max(uGlow.g, uGlow.b));
  vLamp = mix(vec3(1.), warm, .3) * mix(.3, 1.08, uDay);
  float life = fract(aSeed.x + uTime * mix(.028, .05, aSeed.y));
  float round_ = floor(aSeed.x + uTime * mix(.028, .05, aSeed.y));
  vec2 at = fract(vec2(aSeed.z, aSeed.w) + round_ * vec2(.618, .381)) * vec2(.94, .9) + .03;
  float away = abs(mod(aWork - uSun + 9., 6.) - 3.);
  float near = smoothstep(.85, .25, away);
  float a = -1.5707963 + aWork * 1.0471976 + (at.x - .5) * 2. * HALF;
  // 벽에서 떨어져 → 떠돌며 내려와 → 물 위에 눕는다
  float fly = smoothstep(0., .8, life);
  float fall = smoothstep(.12, .8, life);
  float r = uR - .05 - fly * mix(.7, 3.6, aSeed.y);
  a += sin(life * 7. + aSeed.w * 30.) * .06 * fly + (aSeed.z - .5) * .25 * fly;
  float y = mix(LOW + at.y * (HIGH - LOW) + .35 * sin(life * 3.1416), .03, fall * fall);
  vec3 p = vec3(cos(a) * r, y, sin(a) * r);
  vec2 uv = vec2((mod(aWork, 3.) + at.x) / 3., at.y);
  vInk = aWork < 2.5 ? textureLod(uDayA, uv, 2.5).rgb : textureLod(uDayB, uv, 2.5).rgb;
  float turn = aSeed.w * 6.28 + life * mix(-5., 5., aSeed.z) * (1. - smoothstep(.75, .85, life));
  vec2 q = position.xy * vec2(mix(.1, .22, aSeed.y), mix(.03, .055, aSeed.z));
  q = vec2(q.x * cos(turn) - q.y * sin(turn), q.x * sin(turn) + q.y * cos(turn));
  float lie = smoothstep(.74, .84, life);
  vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
  vec3 fwd = vec3(right.z, 0., -right.x);
  vec3 stand = right * q.x + vec3(0., 1., 0.) * q.y * (.4 + .6 * abs(sin(life * 23. + aSeed.x * 40.)));
  p += mix(stand, right * q.x + fwd * q.y, lie);
  vUv = position.xy * 2.;
  vOwn = aSeed.w;
  vSolid = near * smoothstep(.0, .06, life) * smoothstep(1., .86, life) * mix(.55, 1., uDay);
  vWorld = p;
  gl_Position = vSolid < .02 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;

export const strokeFragment = /* glsl */ `
varying vec2 vUv;
varying vec3 vInk, vWorld, vLamp;
varying float vSolid, vOwn;
${LIGHT}${NOISE}
void main() {
  float bristle = noise(vec3(vUv.y * 6. + vOwn * 80., vUv.x * 1.6, vOwn * 30.));
  float body = smoothstep(1., .6, length(vec2(vUv.x, vUv.y)) + (bristle - .5) * .7);
  if (body < .05) discard;
  vec3 col = vInk * vLamp * (.86 + .4 * bristle);
  gl_FragColor = vec4(show(haze(col, vWorld)), body * vSolid);
}
`;
