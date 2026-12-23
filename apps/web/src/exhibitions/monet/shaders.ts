import { NOISE } from '../spring/shaders';

/**
 * 벽은 그림 여섯 점이 이어진 띠다. 빛이 닿은 그림만 제 색이 나고, 나머지는 푸른 그늘에서 쉰다.
 * 바닥은 얕은 연못 — 시선을 되튕겨 벽의 같은 함수를 한 번 더 부른다(거울용으로 장면을 다시 그리지 않는다).
 */
const ROOM = /* glsl */ `
uniform sampler2D uWater, uDayA, uDayB;
uniform float uTime, uSun, uDay, uShow, uR, uH;
uniform vec3 uTint;
const float ARC = 1.0471976;

vec2 waterUv(vec2 p) { return p / (2. * uR) + .5; }

/** 물결이 휘어 빛이 모이는 정도 */
float gather(vec2 p, float e) {
  float c = texture2D(uWater, waterUv(p)).r;
  float n = texture2D(uWater, waterUv(p + vec2(e, 0.))).r + texture2D(uWater, waterUv(p - vec2(e, 0.))).r
          + texture2D(uWater, waterUv(p + vec2(0., e))).r + texture2D(uWater, waterUv(p - vec2(0., e))).r;
  return c * 4. - n;
}

/** 그림 i의 (x, v). 띠 한 장에 세 점씩 들어 있다 */
vec3 work(float i, float x, float v, vec2 gx, vec2 gy) {
  vec2 uv = vec2((mod(i, 3.) + clamp(x, .003, .997)) / 3., clamp(v, .002, .998));
  return i < 2.5 ? textureGrad(uDayA, uv, gx, gy).rgb : textureGrad(uDayB, uv, gx, gy).rgb;
}

/** 이웃한 그림은 이음매에서 서로에게 번져 든다 */
vec3 picture(float u, float v, vec2 gx, vec2 gy, float wob) {
  u = mod(u, 6.);
  float k = floor(u + .5);
  float d = u - k;
  float left = mod(k + 5., 6.), right = mod(k, 6.);
  const float w = .15;
  if (abs(d) > w) return d < 0. ? work(left, 1. + d, v, gx, gy) : work(right, d, v, gx, gy);
  float e = abs(d);
  return mix(work(left, 1. - e, v, gx, gy), work(right, e, v, gx, gy), smoothstep(-w, w, d + wob * w * 2.2 * (1. - d * d / (w * w))));
}

vec3 wallColor(vec3 p, vec3 dx, vec3 dy) {
  float a = atan(p.z, p.x);
  vec2 dir = vec2(cos(a), sin(a));
  float v = p.y / uH;
  float u = (a + 1.5707963) / ARC + 1.5;

  // 화면 한 칸이 그림에서 얼마만큼인지 — 이음매에서 끊기지 않게 자리에서 직접 셈한다
  float r2 = max(dot(p.xz, p.xz), 1e-3);
  vec2 gx = vec2((p.x * dx.z - p.z * dx.x) / r2 / ARC / 3., dx.y / uH);
  vec2 gy = vec2((p.x * dy.z - p.z * dy.x) / r2 / ARC / 3., dy.y / uH);

  float soft = fbm(vec3(dir * 3., v * 2. + uTime * .03));
  float away = abs(mod(u - uSun - .5 + 3., 6.) - 3.);
  float lit = smoothstep(.98, .34, away + (soft - .5) * .45) * uDay;

  // 붓질이 숨 쉬듯 흔들린다 — 빛 받은 그림일수록 더
  vec2 flow = vec2(fbm(vec3(dir * 7., v * 5. - uTime * .06)), fbm(vec3(dir * 7. + 30., v * 5. + uTime * .05))) - .5;
  float amp = .005 + .011 * lit;
  float wave = texture2D(uWater, waterUv(dir * uR * .95)).r;
  vec3 c = picture(u + flow.x * amp, v + flow.y * amp * 1.2 + wave * .02 * (1. - v), gx, gy, fbm(vec3(dir * 2., v * 3.5 + uTime * .02)) * 2. - 1.);

  float luma = dot(c, vec3(.2126, .7152, .0722));
  vec3 rest = mix(vec3(luma), c, .6) * vec3(.36, .52, .95) * .10;
  vec3 col = mix(rest, c * uTint * 1.06, lit);

  // 밤: 밝은 붓 자국만 남아 반짝인다
  float night = 1. - uDay;
  float spark = smoothstep(.34, .78, luma) * noise(vec3(dir * 38., v * 30. + uTime * .22));
  col += c * spark * spark * night * (1.1 + .5 * sin(uTime * .4 + u * 2.));

  // 연못에 되비친 빛이 벽 아래에서 일렁인다
  float g = gather(dir * uR * mix(.97, .45, v), .14);
  col += uTint * clamp(g * 2.6, 0., .5) * smoothstep(.65, 0., v) * (.05 + .22 * lit);

  col *= mix(.72, 1., smoothstep(0., .07, v)) * mix(.8, 1., smoothstep(1., .9, v));
  return max(col, 0.) * uShow;
}

/** 천장의 제 빛 — 빛 받은 그림 쪽이 조금 환하다 */
vec3 ceilColor(vec2 p) {
  float sa = -1.5707963 + (uSun - 1.) * ARC;
  vec2 q = p - vec2(cos(sa), sin(sa)) * uR * .6;
  float glow = exp(-dot(q, q) / (uR * uR * .3));
  float cloud = fbm(vec3(p * .35, uTime * .03));
  vec3 day = uTint * (.010 + .07 * glow) * (.55 + .7 * cloud);
  vec3 night = vec3(.004, .007, .018) * (.5 + cloud);
  float r = length(p) / uR;
  return mix(night, day, uDay) * mix(1., .5, r * r) * uShow;
}

vec3 show(vec3 c) {
  c = 1.12 * c / (1. + .12 * c);
  c = pow(c, vec3(.4545));
  return c + (hash(vec3(gl_FragCoord.xy, fract(uTime) * 91.)) - .5) / 200.;
}
`;

export const wallFragment = /* glsl */ `
varying vec3 vWorld;
${NOISE}${ROOM}
void main() { gl_FragColor = vec4(show(wallColor(vWorld, dFdx(vWorld), dFdy(vWorld))), 1.); }
`;

export const ceilFragment = /* glsl */ `
varying vec3 vWorld;
${NOISE}${ROOM}
void main() {
  // 천장은 어두운 거울 — 그림이 위로도 흐릿하게 이어진다
  vec2 p = vWorld.xz;
  vec3 eye = normalize(vWorld - cameraPosition);
  vec3 ray = vec3(eye.x, min(-eye.y, -.02), eye.z);
  float a = dot(ray.xz, ray.xz), b = dot(p, ray.xz), c = dot(p, p) - uR * uR;
  float t = (-b + sqrt(max(b * b - a * c, 0.))) / max(a, 1e-5);
  float down = uH / -ray.y;
  vec3 hit = vWorld + ray * min(t, down);
  vec3 wall = wallColor(hit, dFdx(hit) * 3., dFdy(hit) * 3.);
  gl_FragColor = vec4(show(ceilColor(p) + (t < down ? wall : vec3(0.)) * .28), 1.);
}
`;

export const floorFragment = /* glsl */ `
varying vec3 vWorld;
${NOISE}${ROOM}
void main() {
  vec2 p = vWorld.xz;
  float e = .07;
  float hx = texture2D(uWater, waterUv(p + vec2(e, 0.))).r - texture2D(uWater, waterUv(p - vec2(e, 0.))).r;
  float hz = texture2D(uWater, waterUv(p + vec2(0., e))).r - texture2D(uWater, waterUv(p - vec2(0., e))).r;
  vec2 small = vec2(noise(vec3(p * 2.1, uTime * .45)), noise(vec3(p * 2.1 + 40., uTime * .45))) - .5;
  vec3 n = normalize(vec3(-hx * 2.4 + small.x * .03, 1., -hz * 2.4 + small.y * .03));

  vec3 eye = normalize(vWorld - cameraPosition);
  vec3 ray = reflect(eye, n);
  ray.y = max(ray.y, .02);
  float a = dot(ray.xz, ray.xz), b = dot(p, ray.xz), c = dot(p, p) - uR * uR;
  float t = (-b + sqrt(max(b * b - a * c, 0.))) / max(a, 1e-5);
  // 물에 비친 그림은 조금 흐리다. 천장도 거울이라, 높이 올라간 빛은 천장에서 접혀 다시 벽에 닿는다
  float high = ray.y * t;
  float turns = floor(high / uH);
  vec3 hit = vec3(p.x + ray.x * t, uH - abs(mod(high, 2. * uH) - uH), p.y + ray.z * t);
  vec3 seen = wallColor(hit, dFdx(hit) * 1.6, dFdy(hit) * 1.6) * pow(.3, min(turns, 4.));

  float facing = clamp(-dot(eye, n), 0., 1.);
  float mirror = mix(.34, 1., pow(1. - facing, 3.));

  float bed = fbm(vec3(p * 1.3, 2.));
  float light = gather(p + eye.xz * .25, .08);
  vec3 deep = mix(vec3(.006, .012, .030), uTint * vec3(.012, .026, .038), uDay) * (.5 + bed);
  deep += uTint * clamp(light * 5., -.04, .8) * (.03 + .10 * uDay);
  vec3 col = max(deep, 0.) * uShow * (1. - mirror * .7) + seen * mirror * .94;
  gl_FragColor = vec4(show(col), 1.);
}
`;

/** 그림에서 떨어져 나온 물감 조각 — 색은 지금 빛 받는 그림에서 가져온다. uFlip이면 연못에 비친 모습 */
export const fleckVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uSun, uDay, uShow, uH, uR, uPixel, uFlip;
uniform sampler2D uWater, uDayA, uDayB;
varying vec3 vColor;
void main() {
  float life = fract(aSeed.x + uTime * mix(.006, .017, aSeed.y));
  float turn = aSeed.z * 6.2832 + uTime * mix(-.025, .035, aSeed.w) + sin(life * 9. + aSeed.x * 40.) * .22;
  float rad = uR * sqrt(aSeed.w) * .97;
  vec3 p = vec3(cos(turn) * rad, .04 + life * uH * .92, sin(turn) * rad);

  float i = mod(floor(uSun + .5 + (aSeed.y - .5) * .9), 6.);
  vec2 uv = vec2((mod(i, 3.) + .05 + .9 * aSeed.z) / 3., .08 + .84 * fract(aSeed.x * 7.31));
  vec3 paint = i < 2.5 ? textureLod(uDayA, uv, 3.).rgb : textureLod(uDayB, uv, 3.).rgb;

  float light = smoothstep(0., .08, life) * smoothstep(1., .8, life);
  light *= .5 + .5 * sin(uTime * mix(.5, 1.9, aSeed.z) + aSeed.x * 60.);
  light *= mix(1., .3, uDay) * uShow;
  if (uFlip > .5) {
    p.y = -p.y;
    p.xz += texture2D(uWater, p.xz / (2. * uR) + .5).r * vec2(1.6, 1.2);
    light *= .45;
  }
  vColor = (paint * 1.5 + .04) * light;
  vec4 mv = viewMatrix * vec4(p, 1.);
  gl_PointSize = clamp(uPixel * mix(.018, .055, aSeed.y * aSeed.w) / max(-mv.z, .4), 1.2, 24.);
  gl_Position = projectionMatrix * mv;
}
`;

export const fleckFragment = /* glsl */ `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(vColor * exp(-d * d * 4.5) * smoothstep(1., .7, d), 1.);
}
`;
