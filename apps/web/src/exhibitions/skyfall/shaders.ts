/** 내려오는 지구 — 셰이더. 잡음과 갈라진 금은 시작할 때 만든 그림판(uNoise·uVein)에서 읽어 휴대폰에서도 가볍다 */

export const BASE = /* glsl */ `
uniform vec3 uLow, uMid, uTop, uHill, uMist, uSun, uGlow;
uniform float uExposure, uStars, uHaze, uNight, uTime, uWhite, uShow;
uniform float uLift, uHeat, uFront, uCrack;
uniform sampler2D uNoise, uVein;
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
/** 갈라진 금까지의 거리(0 = 금) — 굵기가 군데군데 달라 금이 이어지다 사라진다 */
float vein(vec2 p) {
  p += (vec2(n2(p * 2.3), n2(p * 2.3 + 40.)) - .5) * .5;
  return textureLod(uVein, p / 8., 0.).r + .22 * smoothstep(.42, .75, n2(p * .7 + 9.));
}
vec3 tone(vec3 c) {
  c *= uExposure;
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  return mix(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), vec3(1., .985, .955), uWhite) * uShow;
}
vec3 fog(vec3 c, vec3 p) {
  float d = length(p - cameraPosition);
  return mix(c, uMist, (1. - exp(-d * d * (.0004 + uHaze * .0016))) * .9);
}
`;

export const SKY = /* glsl */ `
uniform float uNear;
uniform vec4 uBall, uFace;
uniform float uSize, uDetail;
uniform sampler2D uDay, uLit, uCloud;
/** lod는 낮 사진 크기로 잰다 — 크기가 다른 사진은 그만큼 옮겨 읽는다 */
vec3 photo(sampler2D map, vec2 uv, float lod) {
  return textureLod(map, uv, lod + log2(float(textureSize(map, 0).x) / float(textureSize(uDay, 0).x))).rgb;
}
vec3 globe(vec3 d, float t, float soft, int fine) {
  vec3 P = d * t, n = (P - uBall.xyz) / uBall.w;
  vec3 f = -uBall.xyz, r = normalize(cross(f, vec3(0., 1., 0.))), u = cross(r, f);
  // 우리를 보는 얼굴로 돌린다
  vec3 m = vec3(-dot(n, r), dot(n, u), dot(n, f));
  float c1 = cos(uFace.y), s1 = sin(uFace.y), c2 = cos(uFace.z), s2 = sin(uFace.z);
  m.xy = mat2(c1, s1, -s1, c1) * m.xy;
  m.yz = vec2(m.y * c2 + m.z * s2, m.z * c2 - m.y * s2);
  vec2 uv = vec2(fract((atan(m.x, m.z) + uFace.x) / 6.28318 + .5), asin(clamp(m.y, -1., 1.)) / 3.14159 + .5);
  float lod = uDetail + soft;
  vec3 day = pow(textureLod(uDay, uv, lod).rgb, vec3(1.9)) * 1.7;
  day = mix(day, vec3(.02, .09, .2), .12) * (.72 + .56 * f3(m * 38., fine));
  float cloud = smoothstep(.22, 1., photo(uCloud, uv, lod).r) * .78;
  float lit = smoothstep(-.22, .7, dot(n, normalize(uSun)));
  vec3 col = mix(day, vec3(.84, .87, .9), cloud) * (lit * 1.05 * mix(vec3(1.), uGlow * 1.1 + .45, .35) + .085);
  // 밤 사진의 푸른 땅·바다는 덜어 내고 도시 불빛만 쓴다
  col += pow(max(photo(uLit, uv, lod) - vec3(.13, .13, .22), 0.) * 1.25, vec3(1.5)) * vec3(1., .75, .42) * (1. - lit) * (1. - cloud * .7) * uNight * 1.6;
  col += vec3(.28, .5, .85) * pow(1. - max(dot(n, -d), 0.), 2.6) * (.18 + lit * .95);
  if (uHeat > 0.) {
    // 땅에 가까운 아래쪽부터 달아오르고, 거기서 금이 뻗어 오른다
    float gap = max(P.y, 0.) * 9.;
    col += (vec3(1., .4, .1) * exp(-gap * 2.6) * (.25 + .9 * f3(m * 7., fine)) + vec3(1., .86, .62) * exp(-gap * 20.) * 1.6) * uHeat;
    if (uCrack > 0.) {
      vec2 q = vec2(atan(P.x, -P.z), P.y) * 9.;
      float cut = min(vein(q), vein(q * 2.3 + 3.) + .1 + .1 * gap);
      float reach = exp(-gap * mix(3., .5, uCrack));
      col += vec3(1., .5, .16) * (exp(-cut * 46.) * 2.6 + exp(-cut * 9.) * .35) * uCrack * reach;
    }
  }
  return col;
}
/** 산 세 겹과, 부딪힌 자리의 불빛 — 색에는 가린 만큼이 곱해져 있고 a는 뒤가 비치는 정도 */
vec4 coast(vec3 d, float ball, int fine) {
  float y = max(d.y, 0.);
  vec2 flat2 = normalize(d.xz + 1e-5);
  vec4 c = vec4(0., 0., 0., 1.);
  // 지구가 닿으면 산보다 앞으로 나온다
  float back = 1. - ball * uFront;
  for (int i = 0; i < 3; i++) {
    float j = float(i);
    float top = (.105 - .027 * j) * (.45 + 1.1 * f3(vec3(flat2 * (2. + j * 1.2) + j * 13., j * 5.), fine)) + .004 * n3(vec3(flat2 * (50. + j * 40.), 1.)) * step(1.5, j);
    vec3 hill = mix(uHill, mix(uLow, uMist, .5), .72 - .27 * j);
    hill = mix(hill, uMist, exp(-y * (45. + 15. * j)) * .7);
    float a = smoothstep(-.0012, .0012, top - d.y) * back;
    c = vec4(c.rgb * (1. - a) + hill * a, c.a * (1. - a));
  }
  float haze = exp(-y * 70.) * .5 * back;
  c = vec4(c.rgb * (1. - haze) + uMist * haze, c.a * (1. - haze));
  if (uFront > 0.) {
    // 호수 너머에 닿은 자리 — 불빛과 물보라가 솟는다
    float az = atan(d.x, -d.z), near = exp(-az * az * 3.5);
    float rise = uTime * .035;
    float top = (.03 + .19 * f2(vec2(az * 8., 1. - rise * .4), fine) + .09 * f2(vec2(az * 30., y * 14. - rise * 6.), fine)) * near * uFront;
    float smoke = f2(vec2(az * 20., y * 24. - rise * 9.), fine);
    float body = smoothstep(top, top * .1, y + .03 * (smoke - .5)) * smoothstep(0., .03, top) * .82;
    vec3 fire = mix(vec3(1.3, .5, .18), vec3(1.6, 1.2, .8), smoothstep(top, 0., y));
    c = vec4(c.rgb * (1. - body) + fire * (.12 + .85 * smoke) * body, c.a * (1. - body));
    c.rgb += vec3(1., .5, .18) * uHeat * uFront * (exp(-y * 34.) * .8 + exp(-y * 9.) * .16) * near;
  }
  return c;
}
/** 그 방향의 하늘. fine = 잡음을 겹치는 횟수, soft = 지구 그림을 흐리게 읽는 정도 */
vec3 sky(vec3 d, float soft, int fine) {
  float y = max(d.y, 0.);
  vec3 c = mix(mix(uLow, uMid, smoothstep(0., .28, y)), uTop, smoothstep(.2, .95, y));
  float sd = max(dot(d, normalize(vec3(.55, .03, -1.))), 0.);
  c += uGlow * (pow(sd, 6.) * .45 + pow(sd, 60.) * .5);
  vec2 flat2 = normalize(d.xz + 1e-5);
  float cl = smoothstep(.5, .82, f3(vec3(flat2 * 4., d.y * 14. + uTime * .008), fine)) * smoothstep(.02, .12, d.y) * smoothstep(.6, .15, d.y);
  c = mix(c, mix(uLow, uGlow + uMid * .6, .45), cl * .4);
  if (uStars > 0. && soft < .5) {
    vec3 s = d * 150., cell = floor(s);
    float pick = hash2(cell.xy + cell.z * 17.3);
    float star = step(.9955, pick) * smoothstep(.45, .05, length(fract(s) - .5));
    c += star * uStars * smoothstep(.05, .4, d.y) * (.4 + 1.6 * hash2(cell.yz + 3.)) * (.8 + .2 * sin(uTime * 1.7 + pick * 9000.));
  }
  // 내려오는 지구 — 하늘을 덮고, 끝에는 땅(y=0)에 닿는다
  float rim = acos(clamp(dot(d, uBall.xyz), -1., 1.)) - uSize, edge = 0.;
  vec3 over = c;
  float b = dot(d, uBall.xyz), k = b * b - (1. - uBall.w * uBall.w);
  if (k > 0. && b > 0.) {
    // 진짜 땅이 앞에 놓이면 뒤의 사진은 푸른 공기로 물러난다
    vec3 far = uMid * .55 + uMist * .3, col = uNear < 1. ? mix(globe(d, b - sqrt(k), soft, fine), far, smoothstep(.2, 1., uNear)) : far;
    edge = smoothstep(0., .0025, -rim);
    float veil = uHaze * (1. - .55 * smoothstep(0., .7, d.y)) + (1. - uHaze) * .55 * exp(-y * 7.) * (1. - uHeat);
    over = mix(col + c * .12, c, clamp(veil, 0., 1.));
  }
  c = mix(c + mix(vec3(.25, .42, .7), uGlow, .25) * exp(-max(rim, 0.) * 18.) * .45, over, edge);
  vec4 front = coast(d, edge, fine);
  c = c * front.a + front.rgb;
  return c;
}
`;

export const plain = /* glsl */ `
varying vec3 vWorld, vNormal;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.);
  vWorld = at.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * at;
}
`;

export const skyFragment = /* glsl */ `
${BASE}${SKY}
varying vec3 vWorld;
void main() { gl_FragColor = vec4(tone(sky(normalize(vWorld - cameraPosition), 0., OCTAVES)), 1.); }
`;

/** 산과 불빛만 다시 — 가까이 내려온 땅 앞에 겹쳐 그린다 */
export const coastFragment = /* glsl */ `
${BASE}${SKY}
varying vec3 vWorld;
void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  vec4 c = coast(d, smoothstep(0., .0025, uSize - acos(clamp(dot(d, uBall.xyz), -1., 1.))), OCTAVES);
  float a = max(1. - c.a, min(max(c.r, max(c.g, c.b)), 1.) * .6);
  gl_FragColor = vec4(tone(c.rgb / max(a, .001)), a);
}
`;

export const waterFragment = /* glsl */ `
${BASE}${SKY}
/** 내려온 땅을 물에 뒤집어 비춘 그림 */
uniform sampler2D uMirror;
uniform float uMirrored;
uniform vec2 uScreen;

varying vec3 vWorld;
void main() {
  vec3 v = vWorld - cameraPosition;
  float far = length(v);
  v /= far;
  vec2 q = vWorld.xz;
  // 잔물결 — 결이 다른 물결 여섯 줄의 기울기를 더한다. 멀수록 잔잔해 보인다
  vec2 slope = vec2(0.);
  float a = 1., k = 1.1, turn = .5;
  for (int i = 0; i < 6; i++) {
    vec2 dir = vec2(sin(turn) * .7, cos(turn));
    float ph = dot(q, dir) * k + uTime * sqrt(k) * .9 + n2(q * .35 + float(i) * 9.) * 5.;
    slope += dir * cos(ph) * a;
    a *= .82; k *= 1.72; turn += 2.4;
  }
  // 땅이 울리면 물이 떨린다
  slope *= (.010 + .012 * uHeat) / (1. + far * .035);
  vec3 n = normalize(vec3(slope.x, 1., slope.y));
  vec3 d = reflect(v, n);
  d.y = abs(d.y) + .002;
  d = normalize(d);
  float graze = .1 + .9 * pow(1. - max(dot(-v, n), 0.), 2.6);
  vec3 up = sky(d, 1.5, 3);
  if (uMirrored > 0.) {
    vec4 m = texture2D(uMirror, gl_FragCoord.xy / uScreen + slope * vec2(1.6, 3.2) * min(1., 12. / far + .25));
    up = mix(up, m.rgb / max(m.a, .001), m.a * uMirrored * smoothstep(.0, .05, d.y) * (1. - .5 * uFront * exp(-d.y * 9.)));
  }
  vec3 c = mix(uTop * .35 + uHill * .15, up * .92, clamp(graze + .38, 0., 1.));
  c = mix(c, uMist, (1. - exp(-far * .006)) * .4);
  // 수평선에서는 하늘과 같은 빛이 되어 물과 하늘의 줄이 끊기지 않는다
  float join = smoothstep(50., 380., far);
  if (join > 0.) c = mix(c, sky(normalize(vec3(v.x, .002, v.z)), 1., 3), join);
  gl_FragColor = vec4(tone(c), 1.);
}
`;

export const groundFragment = /* glsl */ `
${BASE}
uniform vec3 uGround, uBloom, uShade;
uniform vec2 uTrees[3];
varying vec3 vWorld;
void main() {
  if (vWorld.y < -.01) discard;
  vec2 q = vWorld.xz;
  vec3 c = uGround * (.35 + .9 * f2(q * 9., 4)) * (.6 + .7 * n2(q * vec2(70., 22.)));
  // 떨어진 꽃잎 — 나무 밑에 많고, 떠오르기 시작하면 땅에서 사라진다
  vec2 board = q * 26. + vec2(f2(q * .9, 2), f2(q * .9 + 9., 2)) * 14.; // 줄이 맞아 보이지 않게 휘운다
  vec2 cell = floor(board);
  vec2 at = fract(board) - .5 - (vec2(hash2(cell + 7.), hash2(cell + 11.)) - .5) * .3;
  float turn = hash2(cell + 5.) * 6.283;
  at = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * at;
  float under = 0.;
  for (int i = 0; i < 3; i++) under = max(under, 1. - smoothstep(1., 7., length(q - uTrees[i])));
  float petal = smoothstep(.50, .62, f2(q * 2.1 + 3., 3) + .18 * under) * step(.3 + .6 * uLift, hash2(cell));
  float range = length(vWorld - cameraPosition);
  float near = 1. - smoothstep(6., 22., range);
  // 끝이 뾰족한 꽃잎 한 장 — 멀어지면 점보다 작아지므로 고른 색으로 풀어 준다
  float leaf = 1. - smoothstep(.30, .40, length(vec2(at.x, at.y * (1.55 + at.x * 1.6))));
  petal *= mix(leaf, .55, smoothstep(5., 16., range));
  c = mix(c, mix(uShade, uBloom, hash2(cell + 3.)) * .72, petal * mix(.4, .85, near));
  float wet = 1. - smoothstep(0., .10, vWorld.y);
  c = mix(c, c * .35 + uMist * .10, wet);
  if (uCrack > 0.) {
    float cut = min(vein(q * .42), vein(q * 1.1 + 5.) + .16);
    float open = smoothstep(0., .5, uCrack - .25 * n2(q * .3));
    c = mix(c, c * .3, open * exp(-cut * 12.) * .8);
    c += vec3(1., .42, .12) * open * uCrack * (exp(-cut * 60.) * 2.6 + exp(-cut * 11.) * .3) * (.75 + .25 * sin(uTime * 1.3 + q.x));
  }
  c += vec3(1., .45, .16) * uHeat * uFront * .012 * smoothstep(14., 0., q.y);
  gl_FragColor = vec4(tone(fog(c, vWorld)), 1.);
}
`;

export const grassVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSeed;
uniform float uTime, uLift;
uniform vec4 uTouch;
varying vec3 vWorld;
varying float vUp, vSeed;
void main() {
  float h = aSeed.x, a = aSeed.y * 6.28, t = position.y + .5;
  vec2 away = aAt.xz - uTouch.xy;
  float push = uTouch.w * exp(-dot(away, away) * 1.4) * exp(-uTouch.z * 1.6);
  float wind = sin(uTime * 1.1 + aAt.x * .8 + aAt.z * .5) * .12;
  // 끌어올리는 힘이 세지면 풀이 곧게 선다
  float bend = (.25 + .5 * aSeed.z) * (1. - .75 * uLift);
  vec3 p = aAt + vec3(cos(a), 0., sin(a)) * position.x * .02 * (1. - t);
  p.xz += (vec2(cos(a + 1.3), sin(a + 1.3)) * bend + vec2(wind, wind * .4) + normalize(away + 1e-4) * push) * t * t * h;
  p.y += t * h * (1. + .25 * uLift);
  vWorld = p; vUp = t; vSeed = aSeed.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;
export const grassFragment = /* glsl */ `
${BASE}
uniform vec3 uGround;
varying vec3 vWorld;
varying float vUp, vSeed;
void main() { gl_FragColor = vec4(tone(fog(mix(uGround * .35, uGround * 1.3 + uGlow * .05, vUp) * (.6 + vSeed * .7), vWorld)), 1.); }
`;

export const barkFragment = /* glsl */ `
${BASE}
uniform vec3 uBark;
varying vec3 vWorld, vNormal;
void main() {
  vec3 n = normalize(vNormal);
  float light = max(dot(n, normalize(vec3(.7, .25, -.6))), 0.) + max(n.y, 0.) * .4;
  vec3 c = uBark * (.5 + .9 * f2(vWorld.xy * vec2(26., 7.), 3)) + uGlow * light * .07 * min(1., uBark.x * 14. + .4);
  c += vec3(1., .42, .14) * uHeat * uFront * max(-n.z, 0.) * .05;
  gl_FragColor = vec4(tone(fog(c, vWorld)), 1.);
}
`;

/** 꽃 한 송이를 놓는 셈 — 저마다 다른 쪽을 보되 보는 사람 쪽으로 조금 돌아선다 */
const CARD = /* glsl */ `
vec3 card(vec3 at, vec4 s, float spin) {
  vec3 n = normalize(vec3(sin(s.y * 6.28 + spin) * .5, s.z - .5, cos(s.y * 6.28 + spin) * .5) + normalize(cameraPosition - at) * .55);
  vec3 a = normalize(cross(n, vec3(.2, 1., .1)));
  return at + (a * position.x + cross(n, a) * position.y) * s.x * 2.;
}
`;
export const bloomVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSeed;
uniform float uTime, uLift;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vSeed;
${CARD}
void main() {
  vec3 at = (modelMatrix * vec4(aAt, 1.)).xyz;
  at.xz += sin(uTime * .8 + at.y + at.x) * .012 * at.y * .4;
  at.y += uLift * .03 * sin(uTime * 7. + aSeed.y * 40.);
  vSeed = aSeed;
  vWorld = card(at, aSeed, 0.);
  vUv = uv * 2. - 1.;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`;
/** 날리는 꽃잎 — 평소에는 떨어지고, 지구가 가까워지면 방향이 바뀌어 하늘로 오른다 */
export const petalVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSeed;
uniform float uTime, uLift, uDrift;
uniform vec4 uTouch;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vSeed;
${CARD}
void main() {
  float tall = 9.;
  float y = mod(aAt.y * tall + uDrift * (.7 + .6 * aSeed.z), tall);
  vec3 at = vec3(aAt.x + sin(uTime * .7 + aSeed.y * 40.) * .35 + y * .14 * uLift, y + .02, aAt.z + cos(uTime * .5 + aSeed.z * 40.) * .3 - y * .1 * uLift);
  vec2 away = at.xz - uTouch.xy;
  float puff = uTouch.w * exp(-dot(away, away) * .5) * exp(-uTouch.z * .9) * exp(-y * .6);
  at.y += puff * .7;
  at.xz += normalize(away + 1e-4) * puff * .4;
  vSeed = vec4(aSeed.xyz, .5 + .5 * aSeed.w);
  // 평소에는 적게, 떠오를수록 많이
  float on = step(fract(aSeed.w * 7.31), .16 + .84 * uLift) * smoothstep(0., .3, y) * smoothstep(tall, tall - 1.5, y);
  vWorld = card(at, vec4(aSeed.x * on, aSeed.yzw), uTime * (1. + aSeed.z * 2.));
  vUv = uv * 2. - 1.;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`;
/** 물에 뜬 꽃잎 */
export const floatVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSeed;
uniform float uTime, uLift;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vSeed;
void main() {
  float a = aSeed.y * 6.28 + uTime * .05 * (aSeed.z - .5);
  vec2 q = position.xy * aSeed.x * 2. * step(uLift * .8, aSeed.z);
  vec3 p = aAt + vec3(q.x * cos(a) - q.y * sin(a) + sin(uTime * .15 + aSeed.y * 9.) * .15, 0., q.x * sin(a) + q.y * cos(a) + cos(uTime * .12 + aSeed.z * 9.) * .12);
  vWorld = p; vUv = uv * 2. - 1.; vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;
/** SHAPE — 꽃 다섯 잎 또는 꽃잎 한 장 */
export const bloomFragment = /* glsl */ `
${BASE}
uniform vec3 uBloom, uShade;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vSeed;
void main() {
  float r = length(vUv);
#ifdef FLOWER
  if (r > .62 + .36 * abs(cos(atan(vUv.y, vUv.x) * 2.5))) discard;
#else
  if (vUv.x * vUv.x * 2.6 + vUv.y * vUv.y > 1.) discard;
#endif
  vec3 c = mix(uShade, uBloom, clamp(vSeed.w * .9 + .25 * (vSeed.y - .5) + .1, 0., 1.)) * (.8 + .25 * r) + uGlow * .1 * vSeed.w;
  c += vec3(1., .45, .18) * uHeat * uFront * .07;
  gl_FragColor = vec4(tone(fog(c * .92, vWorld)), 1.);
}
`;

/** 호수에서 끌려 올라가는 물방울 — 긴 물줄기 */
export const dropVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSeed;
uniform float uRain, uRise;
varying vec3 vWorld;
varying vec2 vUv;
varying float vLight;
void main() {
  float tall = 11.;
  float y = mod(aAt.y * tall + uRise * (.7 + .7 * aSeed.z), tall);
  vec3 side = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
  float on = step(aSeed.w, uRain);
  float len = aSeed.x * (.6 + y * .18) * on;
  vWorld = aAt * vec3(1., 0., 1.) + vec3(0., y + position.y * len, 0.) + side * position.x * (.012 + .012 * aSeed.y);
  vUv = uv;
  vLight = (.35 + .5 * aSeed.y) * smoothstep(0., .25, y) * smoothstep(tall, tall * .55, y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`;
export const dropFragment = /* glsl */ `
${BASE}
varying vec3 vWorld;
varying vec2 vUv;
varying float vLight;
void main() {
  float a = (1. - abs(vUv.x * 2. - 1.)) * smoothstep(0., .8, vUv.y) * smoothstep(1., .93, vUv.y);
  vec3 c = mix(uGlow, vec3(.9, .95, 1.), .6) * .9 + vec3(.5, .2, .05) * uHeat * uFront;
  gl_FragColor = vec4(tone(c), a * vLight);
}
`;

/** 땅에서 떨어져 떠오르는 돌 */
export const rockVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSeed;
uniform float uTime, uRocks;
varying vec3 vWorld;
void main() {
  float up = smoothstep(aSeed.w * .75, aSeed.w * .75 + .25, uRocks);
  float a = aSeed.y * 6.28 + uTime * .12 * (aSeed.z - .3) * up, b = aSeed.z * 6.28 + uTime * .09 * up;
  vec3 p = position * vec3(1.25, .75 + .3 * aSeed.y, 1.) * aSeed.x;
  p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;
  p.yz = mat2(cos(b), sin(b), -sin(b), cos(b)) * p.yz;
  // 떠오르기 전에는 땅에 반쯤 묻혀 있다
  vWorld = p + vec3(aAt.x, mix(aAt.y - aSeed.x * .35, aAt.y + .4 + 3.8 * fract(aSeed.w * 5.7) + .12 * sin(uTime * .6 + aSeed.y * 9.), up), aAt.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}
`;
export const rockFragment = /* glsl */ `
${BASE}
uniform vec3 uGround;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(n, cameraPosition - vWorld) < 0.) n = -n;
  float back = max(dot(n, normalize(vec3(.1, -.35, -.9))), 0.);
  vec3 c = uGround * (.6 + .8 * f2(vWorld.xy * 9., 3)) + uGlow * back * .35 + uMist * max(n.y, 0.) * .08;
  c += vec3(1., .42, .14) * uHeat * uFront * back * .3;
  gl_FragColor = vec4(tone(fog(c, vWorld)), 1.);
}
`;
