import { BASE, INK } from './base';

/** 떨어져 나온 조각 — 우리 하늘로 들어오며 가는 빛줄기로 타서 스러진다. aSeed = 시작 · 걸리는 시간 · 굵기 · 난수 */
export const shardVertex = /* glsl */ `
${BASE}
attribute vec3 aFrom, aTo;
attribute vec4 aSeed;
varying vec2 vAlong;
varying float vPower;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  float t = (uClock - aSeed.x) / aSeed.y;
  if (t <= 0. || t >= 1.3) return;
  // 꼬리는 머리를 따라잡으며 짧아지다 꺼진다
  float head = min(pow(t, .85), 1.), tail = (.24 + .3 * aSeed.w) * smoothstep(0., .3, t), h = max(head - tail * position.x + max(t - 1., 0.) * tail * 3. * position.x, 0.);
  vec3 go = aTo - aFrom, p = aFrom + go * h;
  // 공기에 걸려 조금 휜다
  float sag = length(go) * .06;
  p.y += sag * 4. * h * (1. - h);
  go.y += sag * 4. * (1. - 2. * h);
  float px = length(p - uEye) / uPx, wide = aSeed.z * mix(1., .15, position.x);
  vPower = smoothstep(0., .2, t) * smoothstep(1.3, .8, t) * min(1., wide / (px * .8)) * (.75 + .25 * sin(uTime * 31. + aSeed.w * 90.));
  p += normalize(cross(go, uEye - p)) * position.y * max(wide, px * .8) * 2.2;
  vAlong = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}
`;
export const shardFragment = /* glsl */ `
${INK}
varying vec2 vAlong;
varying float vPower;
void main() {
  float left = 1. - vAlong.x, across = exp(-vAlong.y * vAlong.y * 4.);
  vec3 c = WARM * pow(left, 1.6) * .9 + vec3(1., .74, .46) * pow(left, 5.) * 1.4 + vec3(3.4, 2.7, 2.) * smoothstep(.93, 1., left) * 1.6;
  gl_FragColor = beam(c * across * vPower);
}
`;

/** 재 — 처음엔 지붕 위로 내려앉고, 두 땅이 가까워지면 멈췄다가 거꾸로 떠오른다. aSeed = 난수 넷 */
export const ashVertex = /* glsl */ `
${BASE}
attribute vec3 aAt;
attribute vec4 aSeed;
uniform float uFloat;
varying vec2 vCorner;
varying vec3 vLook;
void main() {
  const float TALL = 17.;
  float y = mod(aAt.y + uFloat * (.5 + .9 * aSeed.y), TALL), k = y / TALL;
  vec3 p = vec3(aAt.x + .55 * sin(uTime * .5 + aSeed.z * 40. + y * .5), y - 4., aAt.z + .45 * cos(uTime * .43 + aSeed.w * 50. + y * .6));
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  // 팔랑이며 옆모습과 앞모습이 번갈아 보인다
  float turn = uTime * (.5 + 1.7 * aSeed.z) + aSeed.w * 6.2832, a = aSeed.x * 6.2832 + uTime * .25 * (aSeed.z - .5), size = .009 + .024 * aSeed.y * aSeed.y;
  float s = max(size, .8 * -mv.z / uPx);
  vec2 q = position.xy * vec2(.22 + .78 * abs(cos(turn)), 1.) * 2. * s;
  mv.xy += vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
  vCorner = position.xy * 2.;
  float share = size / s, face = .5 + .5 * dot(normalize((p - uEye).xz + 1e-4), vec2(.16, -.98));
  vLook = vec3(smoothstep(0., .1, k) * smoothstep(1., .86, k) * share * share * smoothstep(1., 2.4, -mv.z) * .85, face, aSeed.w);
  gl_Position = projectionMatrix * mv;
}
`;
export const ashFragment = /* glsl */ `
${INK}
varying vec2 vCorner;
varying vec3 vLook;
void main() {
  float r = length(vCorner), torn = n2(vCorner * 2.6 + vLook.z * 70.);
  float a = smoothstep(1., .55, r + (torn - .5) * .7) * vLook.x;
  if (a < .02) discard;
  // 노을을 등진 조각은 가장자리로 빛이 샌다
  vec3 c = vec3(.07, .084, .094) * (.6 + .6 * torn) + vec3(.26, .125, .065) * vLook.y * vLook.y * vLook.y * (.3 + .6 * r);
  gl_FragColor = give(c * (1. - .4 * uGold) + vec3(.5, .3, .15) * uGold, a);
}
`;

/** 놀라 달아나는 새들 — 두 날개를 접었다 편다. aSeed = 무리(0·1) · 앞뒤 자리 · 옆자리 · 난수 */
export const birdVertex = /* glsl */ `
${BASE}
attribute vec4 aSeed;
varying vec3 vWorld;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  // 첫 무리는 노을을 가로지르고, 둘째 무리는 떨어지는 지구에서 관람객의 머리 위로 달아난다
  float late = aSeed.x > .5 ? 3. : -20., t = (uClock - late) / (aSeed.x > .5 ? 15. : 24.) - aSeed.y * .16;
  if (t <= 0. || t >= 1.) return;
  vec3 a = aSeed.x > .5 ? vec3(-52., 6., -330.) : vec3(-300., 26., -250.), b = aSeed.x > .5 ? vec3(26., 40., 70.) : vec3(330., 52., -330.);
  vec3 go = normalize(b - a), side = normalize(cross(go, vec3(0., 1., 0.))), p = mix(a, b, t);
  p += side * (aSeed.z * (abs(aSeed.y - .5) * 6. + 26.)) + vec3(0., 9. * sin(t * 5. + aSeed.w * 6.) + 7. * (aSeed.w - .5), 0.);
  // 날개는 두 마디 — 바깥 마디가 반 박자 늦게 따라온다. 이따금 활짝 펴고 미끄러진다
  float glide = smoothstep(-.5, .4, sin(uTime * .9 + aSeed.w * 30.) + .6), phase = uTime * (7. + 3. * aSeed.w) + aSeed.w * 40.;
  float out_ = abs(position.x), bend = min(out_, .42) * (.1 + .8 * glide * sin(phase)) + max(out_ - .42, 0.) * (-.16 + 1.05 * glide * sin(phase - .9));
  vec3 q = position * (.52 + .26 * aSeed.w);
  p += side * q.x + go * q.z + vec3(0., bend * (.52 + .26 * aSeed.w) + q.y, 0.);
  vWorld = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}
`;
export const birdFragment = /* glsl */ `
${INK}
varying vec3 vWorld;
void main() { gl_FragColor = give(haze(vec3(.012, .016, .02), vWorld), 1.); }
`;
