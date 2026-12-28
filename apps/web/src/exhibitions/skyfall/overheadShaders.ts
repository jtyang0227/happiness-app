import { BASE } from './shaders';

/** 내려온 지구의 땅 — (u, v, 높이)를 둥근 땅 위의 자리로 옮긴다. uFlip이 -1이면 호수에 비친 모습을 그린다 */
const PLACE = /* glsl */ `
uniform mat3 uAxes;
uniform vec3 uCore;
uniform float uNear, uFlip, uTime;
varying vec3 vWorld;
varying vec2 vAt;
vec3 place(vec3 p) {
  float a = length(p.xy) / RADIUS;
  vec2 d = a > 0. ? normalize(p.xy) : vec2(0.);
  // 멀리서는 납작하다가 다가올수록 산과 건물이 솟아 보인다
  return uCore + uAxes * vec3(d * sin(a), cos(a)) * (RADIUS + p.z * uNear);
}
vec4 view(vec3 p) { return projectionMatrix * viewMatrix * vec4(p.x, p.y * uFlip, p.z, 1.); }
`;

const LIGHT = /* glsl */ `
uniform mat3 uAxes;
uniform float uNear, uFlip;
varying vec3 vWorld;
varying vec2 vAt;
vec3 beam() { return normalize(vec3(uSun.x, -.42, uSun.z)); }
vec3 shine() { return mix(vec3(1.05, .82, .66), vec3(.3, .43, .7), clamp(uNight, 0., 1.)); }
/** 부딪힌 자리에서 번지는 불빛과, 멀수록 푸르게 잠기는 공기 */
vec3 finish(vec3 c) {
  float low = max(vWorld.y, 0.);
  c += vec3(1., .42, .12) * uHeat * (exp(-low / 9.) * .8 + exp(-low / 30.) * .1) * (.3 + .7 * uFront);
  float far = length(vWorld - cameraPosition);
  vec3 air = mix(uMist * .75 + uGlow * .25, vec3(.6, .24, .1), uHeat * uFront * .35 * exp(-low / 60.));
  return mix(c, air, (1. - exp(-max(far - 110., 0.) / 700.)) * .72);
}
vec4 give(vec3 c, float a) { return vec4(uFlip < 0. ? c : tone(c), a); }
`;

export const terrainVertex = /* glsl */ `
${PLACE}
varying vec2 vMap;
void main() {
  vMap = uv;
  vAt = position.xy;
  vWorld = place(position);
  gl_Position = view(vWorld);
}
`;

export const terrainFragment = /* glsl */ `
${BASE}${LIGHT}
uniform sampler2D uMap;
varying vec2 vMap;
/** 바위의 잔주름 — 접힌 잡음이라 날이 선다. 멀면 가는 겹부터 뺀다 */
float crag(vec2 p, float range) {
  float h = 0., a = 1.;
  p += 3. * vec2(n2(p * .11), n2(p * .11 + 7.));
  for (int i = 0; i < CRAGS; i++) {
    h += a * (1. - abs(2. * n2(p) - 1.)) * smoothstep(900. / float(1 + i * i * 2), 300. / float(1 + i * i * 2), range);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 11.; a *= .5;
  }
  return h;
}
void main() {
  if (vWorld.y < 0.) discard;
  vec4 m = textureLod(uMap, vMap, 0.);
  vec2 s = vMap * 2. - 1., grow = 160. + 1980. * s * s;
  vec2 e = 1. / vec2(textureSize(uMap, 0));
  vec2 slope = vec2(textureLod(uMap, vMap + vec2(e.x, 0.), 0.).r - textureLod(uMap, vMap - vec2(e.x, 0.), 0.).r,
                    textureLod(uMap, vMap + vec2(0., e.y), 0.).r - textureLod(uMap, vMap - vec2(0., e.y), 0.).r) / (4. * e * grow);
  float range = length(vWorld - cameraPosition), high = m.r;
  float rough = f2(vAt * .16, 4), fine = mix(f2(vAt * 1.1 + 5., 3), .5, smoothstep(60., 320., range));
  float rocky = uFlip < 0. ? 0. : smoothstep(4., 26., high), here = crag(vAt * .21, range);
  slope += (vec2(crag((vAt + vec2(.7, 0.)) * .21, range), crag((vAt + vec2(0., .7)) * .21, range)) - here) / .7 * 2.6 * rocky;
  vec3 local = normalize(vec3(-slope, 1.)), n = normalize(uAxes * local);
  float steep = 1. - local.z;
  // 숲 → 바위 → 눈
  vec3 c = mix(vec3(.022, .04, .026), vec3(.05, .055, .034), rough) * (.4 + 1.2 * fine);
  c = mix(c, vec3(.12, .11, .11) * (.35 + 1.3 * fine), smoothstep(.1, .22, steep + .25 * rough - .1) * smoothstep(8., 30., high));
  float snow = smoothstep(35., 43., high + 22. * (here * .6 - .5) + 14. * (rough - .5)) * smoothstep(.72, .56, steep + .2 * (fine - .5));
  c = mix(c, vec3(.44, .5, .58), snow);
  // 골짜기는 그늘지고 산마루는 드러난다
  c *= mix(1., (.3 + 1.2 * m.a * m.a) * (.45 + .55 * here), smoothstep(5., 30., high) * (1. - .6 * snow));
  // 도시는 산과 강이 드러난 뒤에 나타난다
  float wake = smoothstep(.35, .95, uNear);
  float urban = smoothstep(.04, .3, m.b) * (1. - smoothstep(14., 30., high)) * wake;
  c = mix(c, vec3(.05, .05, .055) * (.6 + fine), urban * .85);
  float lit = max(dot(n, beam()), 0.);
  vec3 col = c * shine() * (lit * mix(lit * 1.3, 1., snow * .6) * 2.5 + mix(.1, .24, snow));
  // 산마루 너머 뒤쪽이 비쳐 보이는 조각은 그늘로 둔다
  col *= smoothstep(-.12, .1, dot(n, normalize(cameraPosition - vWorld))) * .85 + .15;
  // 물 — 달빛이 비껴 반짝인다
  vec3 v = normalize(cameraPosition - vWorld), w = normalize(n + (vec3(n2(vAt * 2.2 + uTime * .3), n2(vAt * 2.2 + 9.), n2(vAt * 2.2 + 21. - uTime * .3)) - .5) * .12);
  vec3 sea = uMid * .5 + shine() * (.05 + .22 * pow(1. - max(dot(w, v), 0.), 3.) + 1.4 * pow(max(dot(reflect(-beam(), w), v), 0.), 60.));
  col = mix(col, sea, m.g);
  // 거리의 불빛 — 블록 사이로 난 길, 굵은 길, 그리고 흐르는 차
  float dry = 1. - smoothstep(.0, .3, m.g);
  float ca = cos(TURN), sa = sin(TURN);
  vec2 g = mat2(ca, -sa, sa, ca) * vAt / BLOCK + .5;
  vec2 line = abs(fract(g) - .5), cell = floor(g);
  float px = max(fwidth(g.x), fwidth(g.y));
  // 길마다 폭이 다르다 — 가운데는 차가 흐르고 양옆에 가로등이 늘어선다
  vec2 off = .5 - line, big = step(.7, vec2(hash2(vec2(floor(g.x + .5), 3.)), hash2(vec2(floor(g.y + .5), 8.)))), wide = mix(vec2(.05), vec2(.085), big);
  vec2 road = 1. - smoothstep(wide - px, wide + px, off), curb = smoothstep(px + .018, px * .5, abs(off - wide));
  float street = max(road.x, road.y), glare = max(exp(-off.x * 11.), exp(-off.y * 11.));
  col = mix(col, vec3(.02, .021, .026) * shine() * 2., street * urban * dry * .9);
  vec2 lamp = curb * vec2(smoothstep(.55, .95, cos(g.y * 44.)), smoothstep(.55, .95, cos(g.x * 44.)));
  lamp = mix(lamp, curb * .3, smoothstep(.02, .06, px));
  vec2 way = sign(fract(g) - .5), lane = road * smoothstep(px * .5 + .02, px * .3, abs(off - wide * .5));
  vec2 flow = vec2(sin(g.y * 34. + 9. * n2(vec2(g.y * 2. - way.x * uTime * .1, floor(g.x + .5))) - way.x * uTime * 2.4), sin(g.x * 34. + 9. * n2(vec2(g.x * 2. - way.y * uTime * .1, floor(g.y + .5) + 40.)) - way.y * uTime * 2.4));
  vec2 cars = lane * mix(smoothstep(.3, .9, flow), vec2(.35), smoothstep(.03, .08, px)) * (.35 + 1.1 * big);
  vec3 night = vec3(1., .6, .26) * (max(lamp.x, lamp.y) * 1.5 + glare * .11 + street * .09)
    + mix(vec3(1., .13, .05), vec3(1., .9, .72), step(0., way.x)) * cars.x * 1.5 + mix(vec3(1., .13, .05), vec3(1., .9, .72), step(0., way.y)) * cars.y * 1.5;
  col += night * urban * dry * (.25 + .9 * m.b) * uNight;
  // 변두리와 골짜기 마을 — 흩어진 창
  vec2 q = vAt * .8, k = floor(q);
  float vill = smoothstep(.55, .8, n2(vAt * .021 + 4.)) * smoothstep(.2, .06, steep) * (1. - smoothstep(9., 24., high)) + .5 * smoothstep(.0, .3, m.b);
  float dot2 = smoothstep(.36 + px, .05, length(fract(q) - .5 - (vec2(hash2(k), hash2(k + 9.)) - .5) * .5));
  col += mix(vec3(1., .66, .3), vec3(.85, .92, 1.), step(.8, hash2(k + 2.))) * dot2 * step(1. - .4 * vill, hash2(k + 5.)) * (1. - .85 * urban) * dry * (1. - snow) * wake * uNight * 1.5;
  if (uCrack > 0.) {
    float cut = min(vein(vAt * .035), vein(vAt * .1 + 5.) + .14), open = uCrack * exp(-max(vWorld.y, 0.) / mix(14., 130., uCrack));
    col = mix(col, col * .3, open * exp(-cut * 10.) * .7);
    col += vec3(1., .42, .12) * open * (exp(-cut * 44.) * 3. + exp(-cut * 9.) * .4);
  }
  // 판의 끝은 뒤의 지구 사진 속으로 스민다
  float edge = smoothstep(1., .82, max(abs(s.x), abs(s.y)));
  gl_FragColor = give(finish(col), smoothstep(0., 1., uNear) * edge);
}
`;

/** 건물의 덩어리 하나. TWIST = 비틀린 몸통, ROUND = 둥근 몸통 */
export const houseVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aSeed, aForm;
${PLACE}
varying vec3 vSide;
varying vec2 vRoof;
varying vec4 vWall;
varying vec4 vHouse;
varying vec3 vSize;
void main() {
  float rise = position.z + .5;
#ifdef TWIST
  vec2 grow = vec2(mix(1., aForm.x, rise)), lean = vec2(1. - aForm.x);
  float turn = TURN + aForm.y * rise;
#else
  vec2 grow = mix(vec2(1.), aForm.xy, rise), lean = 1. - aForm.xy;
  float turn = TURN;
#endif
  float ca = cos(turn), sa = sin(turn);
  vec2 p = position.xy * aSeed.xy * grow;
  vec3 at = aAt + vec3(p.x * ca - p.y * sa, p.x * sa + p.y * ca, rise * aSeed.z);
  vAt = at.xy;
  vRoof = position.xy;
  // 비스듬한 벽은 그만큼 위를 본다
  vec3 n = normalize(vec3(normal.xy, normal.z + dot(abs(normal.xy), lean * aSeed.xy) * .5 / aSeed.z));
  vSide = vec3(n.x * ca - n.y * sa, n.x * sa + n.y * ca, n.z);
  float half_ = abs(normal.x) > .5 ? aSeed.y * grow.y * .5 : aSeed.x * grow.x * .5, along = abs(normal.x) > .5 ? p.y : p.x;
#ifdef ROUND
  along = atan(position.y, position.x) * aSeed.x * .5; half_ = 99.;
#endif
  // 벽을 따라 잰 자리 · 건물 바닥부터의 높이 · 모서리까지 · 덩어리 바닥부터의 높이
  vWall = vec4(along, aForm.w + rise * aSeed.z, half_, rise * aSeed.z);
  vHouse = vec4(aSeed.w, aSeed.z, aForm.z, normal.z);
  vSize = vec3(aSeed.xy * grow, aForm.w);
  vWorld = place(at);
  gl_Position = view(vWorld);
}
`;
export const houseFragment = /* glsl */ `
${BASE}${LIGHT}
varying vec3 vSide;
varying vec2 vRoof;
varying vec4 vWall;
varying vec4 vHouse;
varying vec3 vSize;
/** 줄무늬 하나 — 점보다 가늘어지면 고른 값으로 풀린다 */
float bar(float x, float w) {
  float px = fwidth(x), f = abs(fract(x) - .5) * 2.;
  return mix(smoothstep(1. - w - px * 1.5, 1. - w + px * 1.5, f), w, smoothstep(.35, 1., px));
}
/** 유리에 비친 둘레 — 위쪽은 거꾸로 선 도시의 불빛, 가운데는 밝은 지평선, 아래는 호수 */
vec3 around(vec3 r, float id) {
  vec3 c = mix(uMid * .55, uGlow * .8 + uMist * .3, exp(-abs(r.y - .04) * 7.));
  float spots = n2(r.xz * 14. / (abs(r.y) + .25) + id * 30.);
  return c + vec3(1., .6, .26) * smoothstep(.1, .5, r.y) * smoothstep(.45, .85, spots) * uNight * .55;
}
void main() {
  if (vWorld.y < 0.) discard;
  float id = vHouse.x, tall = vHouse.y;
  int skin = int(vHouse.z + .5);
  vec3 n = normalize(uAxes * vSide), v = normalize(cameraPosition - vWorld);
  if (dot(n, v) < 0.) n = -n;
  float sun = max(dot(n, beam()), 0.);
  vec3 tint = fract(id * 7.3) < .4 ? vec3(.2, .17, .14) : fract(id * 7.3) < .7 ? vec3(.15, .16, .18) : vec3(.21, .2, .185);
  tint *= .65 + .7 * fract(id * 13.7);
  vec3 lampy = fract(id * 9.7) < .6 ? vec3(1., .64, .3) : fract(id * 9.7) < .85 ? vec3(.55, .8, 1.) : vec3(1., .42, .5);
  bool wall = abs(vHouse.w) < .5;
  float z = vWall.y, corner = vWall.z - abs(vWall.x);
  vec3 c, glow = vec3(0.);

  if (wall && skin <= 4) {
    // 층과 칸 — 겉마다 칸의 폭과 창의 크기가 다르다
    float bay = skin == 0 ? .42 : skin == 1 ? .58 : skin == 2 ? 1.5 : skin == 3 ? .5 : .95, floorH = skin == 4 ? .86 : .74;
    vec2 g = vec2(vWall.x / bay + .5, z / floorH), k = floor(g), f = fract(g);
    vec2 px = fwidth(g);
    float soft = smoothstep(.4, 1.05, max(px.x, px.y));
    vec4 hole = skin == 0 ? vec4(.05, .95, .1, .97) : skin == 1 ? vec4(.22, .78, .24, .82) : skin == 2 ? vec4(.02, .98, .36, .9) : skin == 3 ? vec4(.24, .9, .14, .9) : vec4(.1, .9, .3, .9);
    vec2 lo = smoothstep(hole.xz - px, hole.xz + px, f), hi = smoothstep(hole.yw + px, hole.yw - px, f);
    float pane = mix(lo.x * lo.y * hi.x * hi.y, (hole.y - hole.x) * (hole.w - hole.z), soft);
    // 모서리 기둥 · 기계층 · 1층
    float post = smoothstep(.2, .1, corner), plant = step(.93, fract((k.y + floor(id * 9.)) / 15.)), lobby = step(z, 1.7);
    pane *= (1. - post) * (1. - plant * .85);
    // 벽 — 기둥은 튀어나와 밝고, 창 바로 위는 그늘진다
    float rib = skin == 3 ? bar(g.x, .24) : skin == 0 ? bar(g.x / 4., .05) : 0.;
    float slab = skin == 2 || skin == 4 ? smoothstep(.3, .1, f.y) * (1. - soft) : 0.;
    vec3 stone = (skin == 0 ? tint * .5 : tint * .85) * (.8 + .35 * n2(vec2(vWall.x, z) * .9 + id * 70.));
    c = stone * shine() * (sun * 2.3 + .26) * (1. + .5 * rib + .5 * slab + .35 * post);
    c *= 1. - .6 * plant * bar(z * 6., .5);
    float shade = (1. - soft) * smoothstep(hole.w - .22, hole.w, f.y);
    // 유리 — 어두운 속에 둘레가 비친다
    float fres = .1 + .9 * pow(1. - max(dot(n, v), 0.), 4.);
    vec3 wob = (vec3(hash2(k + id * 300.), hash2(k + 31.), hash2(k + 57.)) - .5) * .05 * (1. - soft);
    vec3 pic = vec3(.012, .017, .026) + around(reflect(-v, normalize(n + wob)), id) * (skin == 0 ? .3 + fres : .12 + .6 * fres) * mix(vec3(1.), vec3(.7, .95, 1.1), fract(id * 4.1));
    c = mix(c, pic * (1. - .6 * shade), pane);
    // 불 켜진 창 — 층마다, 칸 묶음마다 다르게 모여 켜진다
    float party = hash2(vec2(k.y, floor(id * 700.))), wing = hash2(vec2(floor(g.x / 5.), k.y + id * 500.));
    float busy = (skin == 4 ? .26 : .04 + .3 * pow(fract(id * 5.9), 2.)) + .5 * step(.9, party) + .2 * step(.68, wing);
    float on = mix(step(1. - busy, hash2(k + floor(id * 900.))), busy, soft), dim = mix(.35 + .9 * hash2(k + 40.), .8, soft);
    vec3 warm = mix(vec3(1., .67, .34), vec3(.8, .9, 1.), step(.66, mix(hash2(vec2(k.y, id * 90.)), hash2(k + 7.), skin == 4 ? 1. : .3)));
    // 방 안의 천장등 — 창 위쪽이 밝고 아래로 어두워진다
    float room = mix(.45 + .75 * smoothstep(hole.z, hole.w, f.y), .85, soft);
    glow += warm * pane * on * dim * room * (.16 + .95 * uNight);
    glow += vec3(1., .74, .42) * lobby * (.35 + .65 * bar(vWall.x / .8, .7)) * (1. - post) * uNight * .9;
    if (skin == 4) {
      // 베란다 난간
      float rail = smoothstep(.36, .32, f.y) * (1. - soft) * step(fract(g.x * .5), .5);
      c = mix(c, tint * shine() * (sun * 2.4 + .4), rail * .8);
    }
    // 물러난 층의 발치에서 올려 비추는 불빛
    float set = step(.5, vSize.z);
    glow += lampy * set * exp(-vWall.w / 2.2) * uNight * .34 * (.5 + .5 * rib) * step(.5, fract(id * 3.7));
    c *= mix(1., .55 + .45 * smoothstep(0., 1.2, vWall.w), set);
    // 모서리를 따라 선 불빛 줄
    glow += lampy * smoothstep(.09, .03, corner) * step(.78, fract(id * 31.7)) * step(12., tall) * uNight * .9;
    // 꼭대기 테두리
    glow += lampy * smoothstep(.34, .2, tall - vWall.w) * step(9., tall) * step(.4, fract(id * 17.1)) * uNight * .7;
    glow += vec3(1., .52, .2) * exp(-max(z, 0.) / 2.6) * .2 * uNight;
  } else if (skin == 6) {
    c = tint * shine() * (sun + .2);
    float fin = wall ? .5 + .5 * bar(vWall.x / .3, .55) : .5;
    // 큰 왕관은 아래에서 올려 비춘 돌, 작은 띠와 등은 스스로 빛난다
    bool crown = tall > 2.2 && vSize.z > 2. && vWall.z < 90. && tall < 14.;
    glow += lampy * uNight * (crown ? (.1 + .55 * exp(-vWall.w / tall * 2.6)) * (.25 + .75 * bar(vWall.x / .42, .5)) * (.6 + .4 * bar(vWall.w / .8, .7)) : fin * .85);
  } else if (skin == 7) {
    // 기와지붕
    vec3 tile = fract(id * 7.7) < .45 ? vec3(.2, .085, .05) : fract(id * 7.7) < .75 ? vec3(.09, .1, .125) : vec3(.12, .09, .07);
    c = tile * shine() * (sun * 2.4 + .3) * (.75 + .4 * bar(vWall.x / .22, .4)) * (.8 + .4 * hash2(floor(vWall.xw * vec2(4.5, 6.))));
  } else if (skin == 8) {
    // 다리 바닥과 헬기장
    c = vec3(.075, .08, .09) * shine() * (sun * 2. + .4);
#ifdef ROUND
    float r = length(vRoof) * 2.;
    float ring = smoothstep(.05, .02, abs(r - .74)), h = max(step(abs(abs(vRoof.x) - .13), .025) * step(abs(vRoof.y), .18), step(abs(vRoof.y), .025) * step(abs(vRoof.x), .13));
    c += vec3(.9, .8, .5) * max(ring, h) * (wall ? 0. : 1.) * (.12 + .4 * uNight);
    glow += vec3(.4, 1., .6) * step(.93, r) * step(.6, bar(atan(vRoof.y, vRoof.x) * 1.91, .4)) * uNight * .7;
#else
    float lane = vRoof.y * 2., along = vRoof.x * vSize.x;
    glow += (lane > 0. ? vec3(1., .16, .07) : vec3(1., .86, .6)) * smoothstep(.55, .95, sin(along * 2.6 + uTime * 3. * sign(lane))) * smoothstep(.25, .1, abs(abs(lane) - .45)) * uNight * (wall ? 0. : 1.);
    glow += vec3(1., .66, .3) * (wall ? .5 : smoothstep(.86, .95, abs(lane))) * bar(along / 1.4, .3) * uNight;
#endif
  } else if (skin == 9) {
    // 줄과 뼈대 — 사이는 비어 있다
    float up = vWall.w / tall, wide = vWall.z * 2.;
#ifndef ROUND
    float hold = tall > 7.5 && tall < 8.5
      ? max(bar(vWall.x / wide * 9. + .5, .16), smoothstep(.05, .0, 1. - abs(vWall.x) / vWall.z))
      : max(max(bar((vWall.x + vWall.w) / .8, .22), bar((vWall.x - vWall.w) / .8, .22)), step(corner, .07));
    if (!wall && tall > 7.5 && tall < 8.5) discard;
    if (hold < .42) discard;
#endif
    c = vec3(.34, .3, .24) * shine() * (sun * 2. + .5);
    glow += vec3(1., .74, .42) * uNight * (.1 + .16 * (1. - up));
  } else if (skin == 10) {
    c = vec3(.03, .055, .028) * (.5 + 1.3 * n2(vWall.xy * 3. + id * 60.)) * shine() * (sun * 2. + .5) + vec3(1., .6, .25) * .05 * exp(-vWall.w * 1.6) * uNight;
  } else {
    // 옥상과 설비
    vec2 q = vRoof * vSize.xy;
    vec2 edge = vSize.xy * .5 - abs(q);
    float rim = wall ? 1. : min(edge.x, edge.y);
#ifdef ROUND
    if (!wall) rim = vSize.x * (.5 - length(vRoof));
#endif
    c = (wall ? vec3(.15, .145, .135) : mix(vec3(.05, .052, .056), vec3(.15, .14, .125), fract(id * 41.))) * shine() * (sun * 2.2 + .32);
    if (wall) {
      // 환기 창살
      c *= .72 + .5 * bar(vWall.w / .16, .5) * step(.12, corner);
      c *= .6 + .4 * smoothstep(0., .5, vWall.w);
    } else {
      // 방수판의 이음매, 얼룩, 배관, 난간 안쪽의 그늘
      c *= .7 + .6 * n2(q * 1.6 + id * 90.);
      c *= 1. - .35 * max(bar(q.x / 1.3, .05), bar(q.y / 1.3, .05));
      c += vec3(.13) * shine() * smoothstep(.07, .03, abs(q.y - vSize.y * .2)) * step(abs(q.x), vSize.x * .42) * step(3., vSize.x);
      c *= .5 + .5 * smoothstep(.1, .8, rim);
      c += tint * shine() * .9 * smoothstep(.16, .1, rim);
      glow += lampy * smoothstep(.16, .1, rim) * step(.45, fract(id * 17.1)) * step(14., tall) * uNight * .35;
      glow += vec3(1., .75, .45) * smoothstep(.35, .0, length(abs(q) - vSize.xy * .36)) * step(3., vSize.x) * uNight * .5;
    }
  }
  // 첨탑 끝에서 천천히 깜박이는 붉은 등
  if (skin == 6 && vSize.x < 1.2) glow += vec3(1., .1, .05) * smoothstep(.72, 1., vWall.w / tall) * (1.4 + 1.2 * sin(uTime * 2.6 + id * 40.));
  gl_FragColor = give(finish(c + glow), smoothstep(.45, 1., uNear));
}
`;

export const mistFragment = /* glsl */ `
${BASE}${LIGHT}
varying vec2 vMap;
void main() {
  if (vWorld.y < 0.) discard;
  vec2 q = vAt * .012 + uTime * .006;
  float d = f2(q + f2(q * 2.1, 3) * .9, 5);
  float body = smoothstep(.5, .82, d) * smoothstep(40., 190., length(vWorld - cameraPosition));
  vec2 s = abs(vMap * 2. - 1.);
  float thick = smoothstep(.5, 1., d);
  vec3 c = shine() * mix(.75, .3, thick) + uMist * .5 + vec3(1., .5, .2) * uHeat * uFront * .1;
  gl_FragColor = give(finish(c), body * .62 * smoothstep(.1, .8, uNear) * smoothstep(1., .75, max(s.x, s.y)));
}
`;
