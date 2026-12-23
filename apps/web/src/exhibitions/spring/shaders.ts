/**
 * 벽과 바닥이 같은 빛을 본다: 바닥은 시선을 되튕겨 벽의 같은 함수를 한 번 더 부른다(거울용으로 장면을 다시 그리지 않는다).
 * 물결 높이(uWater)는 바닥에서는 물결, 벽에서는 안쪽일수록 위로 펼친 빛 무늬가 된다.
 */
export const NOISE = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  return noise(p) * .55 + noise(p * 2.1 + 7.) * .29 + noise(p * 4.3 + 19.) * .16;
}
`;

const ROOM = /* glsl */ `
uniform sampler2D uWater;
uniform float uTime, uWell, uRise, uR, uH;
const vec3 JADE = vec3(.03, .42, .34);
const vec3 DEEP = vec3(.004, .022, .024);
const vec3 SILVER = vec3(.78, .93, .92);

vec2 waterUv(vec2 p) { return p / (2. * uR) + .5; }

/** 물결이 휘어 빛이 모이는 정도 */
float gather(vec2 p, float e) {
  float c = texture2D(uWater, waterUv(p)).r;
  float n = texture2D(uWater, waterUv(p + vec2(e, 0.))).r + texture2D(uWater, waterUv(p - vec2(e, 0.))).r
          + texture2D(uWater, waterUv(p + vec2(0., e))).r + texture2D(uWater, waterUv(p - vec2(0., e))).r;
  return c * 4. - n;
}

/** 무늬 값이 같은 자리를 잇는 가는 물줄기 */
float strand(float f, float width) {
  float w = clamp(fwidth(f), .002, .5);
  float d = abs(fract(f) - .5);
  return smoothstep(width + w, width * .2, d) * min(1., width / w * 1.6) * smoothstep(.6, .2, w);
}

vec3 wallColor(vec3 p) {
  float a = atan(p.z, p.x);
  vec2 dir = vec2(cos(a), sin(a));
  float y = clamp(p.y / uH, 0., 1.);

  float stone = fbm(vec3(dir * 6., p.y * 1.5));
  vec3 col = DEEP * (.15 + 1.5 * stone * stone * stone) * mix(1.6, .5, y);

  // 물줄기는 위로 길게 늘어진 무늬에서 나온다
  vec3 q = vec3(dir * 4.2, p.y * .085 - uTime * .03);
  float sway = fbm(vec3(dir * 2.2, p.y * .2 - uTime * .05));
  float field = fbm(q + vec3(dir.y, -dir.x, 0.) * (sway - .5) * 1.1);

  // 줄기마다 오르는 높이가 다르다
  float edge = uRise * (.75 + .5 * noise(vec3(dir * 7., uTime * .05))) + (field - .5) * .15;
  float lit = smoothstep(edge + .10, edge - .38, y);
  float tip = exp(-pow((y - edge + .03) * 15., 2.));

  // 빛이 줄기를 타고 오르는 맥
  float pulse = noise(vec3(dir * 11., p.y * .8 - uTime * .75));
  pulse = .22 + 1.5 * pulse * pulse * pulse * 1.6;

  float wide = strand(field * 13., .055);
  float fine = strand(field * 39. + sway * 2., .09);
  col += JADE * lit * (.04 + .26 * field * field) * (.4 + .7 * uWell) * mix(1.5, .3, y);
  col += mix(JADE * 2., SILVER, .6) * wide * (lit * 1.1 + tip * .15) * pulse * (.45 + .8 * uWell);
  col += mix(JADE * 2., SILVER, .35) * fine * lit * pulse * .5;
  col += JADE * fine * .035 * (1. - y);

  // 바닥의 물결을 벽에 펼친다: 가장자리의 물결은 벽 아래, 샘 가까운 물결은 벽 위
  float r = uR * mix(.97, .30, y);
  float g = gather(dir * r, .16);
  col += mix(JADE, SILVER, .22) * clamp(g * 3.4 - .03, 0., .7) * smoothstep(.85, .2, y);

  // 다음 방으로 이어질 어두운 길목
  float side = abs(atan(sin(a - 1.5708), cos(a - 1.5708))) * uR;
  float arch = max(side - .85, length(vec2(side, max(p.y - 2.0, 0.))) - .85);
  float open = smoothstep(.02, -.04, arch) * step(p.y, 2.86);
  col = mix(col, vec3(.001, .004, .005), open);
  col += SILVER * .05 * exp(-abs(arch) * 26.);
  return max(col, 0.);
}

/** 천장 — 가운데 동그랗게 트인 곳에서 달빛 같은 빛이 든다 */
vec3 ceilColor(vec2 p) {
  float r = length(p);
  float stone = fbm(vec3(p * .8, 4.));
  float hole = smoothstep(1.75, 1.35, r);
  vec3 col = DEEP * stone * .5 + JADE * .10 * exp(-max(r - 1.7, 0.) * 1.1) * (.4 + uWell);
  vec3 sky = mix(vec3(.55, .95, .90), vec3(.15, .55, .50), smoothstep(.2, 1.7, r)) * (.55 + .5 * fbm(vec3(p * 1.3, uTime * .06))) * (.10 + .24 * uWell);
  return mix(col, sky, hole);
}

vec3 show(vec3 c) {
  c = 1. - exp(-c * 1.7);
  c = pow(c, vec3(.4545));
  c = mix(c, c * c * (3. - 2. * c), .55);
  return c + (hash(vec3(gl_FragCoord.xy, fract(uTime) * 91.)) - .5) / 160.;
}
`;

export const worldVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const wallFragment = /* glsl */ `
varying vec3 vWorld;
${NOISE}${ROOM}
void main() { gl_FragColor = vec4(show(wallColor(vWorld)), 1.); }
`;

export const ceilFragment = /* glsl */ `
varying vec3 vWorld;
${NOISE}${ROOM}
void main() { gl_FragColor = vec4(show(ceilColor(vWorld.xz)), 1.); }
`;

export const floorFragment = /* glsl */ `
varying vec3 vWorld;
${NOISE}${ROOM}
void main() {
  vec2 p = vWorld.xz;
  float e = .07;
  float hx = texture2D(uWater, waterUv(p + vec2(e, 0.))).r - texture2D(uWater, waterUv(p - vec2(e, 0.))).r;
  float hz = texture2D(uWater, waterUv(p + vec2(0., e))).r - texture2D(uWater, waterUv(p - vec2(0., e))).r;
  vec2 small = vec2(noise(vec3(p * 2.3, uTime * .5)), noise(vec3(p * 2.3 + 40., uTime * .5))) - .5;
  vec3 n = normalize(vec3(-hx * 2.4 + small.x * .035, 1., -hz * 2.4 + small.y * .035));

  vec3 eye = normalize(vWorld - cameraPosition);
  vec3 ray = reflect(eye, n);
  ray.y = max(ray.y, .02);
  float a = dot(ray.xz, ray.xz), b = dot(p, ray.xz), c = dot(p, p) - uR * uR;
  float t = (-b + sqrt(max(b * b - a * c, 0.))) / max(a, 1e-5);
  float up = uH / ray.y;
  vec3 seen = t < up ? wallColor(vWorld + ray * t) : ceilColor(p + ray.xz * up);

  float facing = clamp(-dot(eye, n), 0., 1.);
  float mirror = mix(.10, 1., pow(1. - facing, 3.));

  float r = length(p);
  float bed = fbm(vec3(p * 1.6, 2.));
  float light = gather(p + eye.xz * .25, .08);
  vec3 col = DEEP * (.25 + bed * .6);
  col += JADE * (exp(-r * r * .55) * (.25 + 1.5 * uWell) + .12 * exp(-r * .25) * uWell);
  col += mix(JADE, SILVER, .55) * clamp(light * 6., -.1, 1.) * (.3 + .5 * exp(-r * .2));
  col = max(col, 0.) * (1. - mirror * .6) + seen * mirror * .9;
  gl_FragColor = vec4(show(col), 1.);
}
`;

/** 물결 한 칸: x = 높이, y = 속도 */
export const waterFragment = /* glsl */ `
uniform sampler2D uPrev;
uniform vec2 uCell;
uniform vec4 uHits[8]; // xz, 크기, 세기
uniform float uPush, uR;
varying vec2 vUv;
float around(vec2 d, float own) {
  vec2 q = vUv + d;
  return length(q - .5) < .498 ? texture2D(uPrev, q).r : own; // 벽에서 되돌아온다
}
void main() {
  vec2 s = texture2D(uPrev, vUv).rg;
  float mean = (around(vec2(uCell.x, 0.), s.x) + around(vec2(-uCell.x, 0.), s.x)
              + around(vec2(0., uCell.y), s.x) + around(vec2(0., -uCell.y), s.x)) * .25;
  s.y += (mean - s.x) * .9;
  s.y *= .9935;
  s.x = mix(s.x + s.y, mean, .035) * .9992; // 칸 크기의 잔떨림을 눌러 준다
  vec2 p = (vUv - .5) * 2. * uR;
  for (int i = 0; i < 8; i++) {
    vec2 d = p - uHits[i].xy;
    float k = dot(d, d) / (uHits[i].z * uHits[i].z);
    s.x -= uHits[i].w * (1. - k) * exp(-k);
  }
  s.y += uPush * exp(-dot(p, p) * 3.);
  gl_FragColor = vec4(clamp(s, -2., 2.), 0., 1.);
}
`;

export const quadVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;

/** 샘에서 천장으로 떠오르는 물방울. uFlip이면 바닥에 비친 모습 */
export const dropVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uWell, uH, uR, uPixel, uFlip;
uniform sampler2D uWater;
varying float vLight;
varying float vCool;
void main() {
  float life = fract(aSeed.x + uTime * mix(.012, .034, aSeed.y));
  float y = life * uH;
  float turn = aSeed.z * 6.2832 + life * mix(2., 5., aSeed.w) + uTime * .05;
  float spread = mix(.12, mix(.5, 2.4, aSeed.w * aSeed.w), smoothstep(0., .55, life)) * mix(1., .45, smoothstep(.6, 1., life));
  spread += .12 * sin(life * 20. + aSeed.z * 50.);
  float stray = step(.86, aSeed.y);
  spread = mix(spread, uR * .9 * sqrt(aSeed.w), stray);
  vec3 p = vec3(cos(turn) * spread, y, sin(turn) * spread);
  float shown = step(aSeed.w * .97, .16 + uWell);
  vLight = shown * smoothstep(0., .06, life) * smoothstep(1., .86, life) * mix(1., .35, stray);
  vLight *= .55 + .45 * sin(uTime * mix(.6, 2.2, aSeed.z) + aSeed.x * 60.);
  vCool = aSeed.z;
  if (uFlip > .5) {
    p.y = -p.y;
    p.xz += texture2D(uWater, p.xz / (2. * uR) + .5).r * vec2(1.6, 1.2);
    vLight *= .42;
  }
  vec4 mv = viewMatrix * vec4(p, 1.);
  float size = mix(.016, .05, aSeed.y * aSeed.w);
  gl_PointSize = clamp(uPixel * size / max(-mv.z, .4), 1.2, 26.);
  gl_Position = projectionMatrix * mv;
}
`;

export const dropFragment = /* glsl */ `
varying float vLight;
varying float vCool;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float a = exp(-d * d * 4.5) * smoothstep(1., .7, d);
  gl_FragColor = vec4(mix(vec3(.45, .95, .82), vec3(.92, .98, 1.), vCool) * a * vLight, 1.);
}
`;

/** 천장에서 내려오는 빛기둥 */
export const beamFragment = /* glsl */ `
varying vec3 vWorld;
uniform float uTime, uWell, uH;
${NOISE}
void main() {
  vec3 eye = normalize(vWorld - cameraPosition);
  vec2 out2 = normalize(vWorld.xz);
  float rim = pow(abs(dot(normalize(eye.xz), out2)), 2.5);
  float dust = .55 + .6 * fbm(vec3(vWorld.xz * 1.4, vWorld.y * .5 - uTime * .12));
  float y = vWorld.y / uH;
  gl_FragColor = vec4(vec3(.42, .78, .74) * rim * dust * (.05 + .11 * uWell) * smoothstep(-.02, 1., y), 1.);
}
`;
