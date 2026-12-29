import { BLOCK, NAMSAN, RIVER, TURNS } from './city';
import { BASE, INK } from './base';
import { LOOK } from './globeShaders';

const f = (x: number) => x.toFixed(4);

/** 도시의 땅 — 언덕의 숲, 거리의 불빛과 흐르는 차, 강 */
export const groundVertex = /* glsl */ `
${BASE}
varying vec3 vWorld, vTurn;
varying vec3 vAt;
void main() {
  vAt = position;
  vWorld = place(position);
  vTurn = facing(normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.);
}
`;

export const groundFragment = /* glsl */ `
${INK}${LOOK}
varying vec3 vWorld, vTurn;
varying vec3 vAt;
void main() {
  vec3 n = normalize(vTurn), eye = uEye - vWorld;
  float far = length(eye);
  vec3 v = eye / far;
  vec2 p = vAt.xy;
  float high = vAt.z, rough = f2(p * .3, 4);
  float bank = abs(p.y - river(p.x)) - ${f(RIVER)};
  float hill = smoothstep(2.5, 6., high);
  vec3 day = vec3(.24, .37, .43) * (.35 + .65 * max(n.y * (uSide > .5 ? -1. : 1.), 0.)) + WARM * max(dot(n, BEAM), 0.) * 1.5;
  day = day * evening(vWorld) + fire(vWorld, n);

  // 숲과 바위
  vec3 c = mix(vec3(.03, .046, .036), vec3(.085, .088, .058), rough) * (.35 + 2.2 * n2(p * .8) * n2(p * 1.9 + 7.)) * (uSide > .5 ? 1.25 : .7 - .42 * smoothstep(60., 20., far));
  c = mix(c, vec3(.1, .095, .09), smoothstep(.62, .74, rough) * smoothstep(20., 60., high) * .7);
  c = mix(vec3(.03, .034, .038) * (.6 + .8 * rough), c, hill) * day;

  // 거리 — 블록 사이로 난 길, 다섯 블록마다 큰길
  float turn = p.y < river(p.x) ? ${f(TURNS[0])} : ${f(TURNS[1])}, ca = cos(turn), sa = sin(turn);
  vec2 g = vec2(p.x * ca + p.y * sa, p.y * ca - p.x * sa) / ${f(BLOCK)} + .5;
  float px = max(fwidth(g.x), fwidth(g.y));
  vec2 way = floor(g + .5), off = abs(fract(g + .5) - .5), side = sign(fract(g + .5) - .5);
  vec2 big = step(abs(mod(way, 5.) - 2.), vec2(.5)), wide = mix(vec2(.07), vec2(.14), big);
  vec2 road = 1. - smoothstep(wide - px, wide + px, off);
  vec2 curb = smoothstep(px + .02, px * .5, abs(off - wide));
  vec2 lamp = curb * mix(smoothstep(.55, .95, cos(g.yx * 44.)), vec2(.3), smoothstep(.02, .06, px));
  vec2 lane = road * smoothstep(px * .5 + .024, px * .3, abs(off - wide * .5));
  vec2 roll = g.yx * 30. - side * uTime * vec2(2.2, 2.2) + 8. * vec2(n2(vec2(g.y * 1.7 - side.x * uTime * .1, way.x)), n2(vec2(g.x * 1.7 - side.y * uTime * .1, way.y + 40.)));
  vec2 cars = lane * mix(smoothstep(.25, .9, sin(roll)), vec2(.36), smoothstep(.03, .08, px)) * (.5 + 1.5 * big);
  vec3 tail = vec3(1., .16, .05), head = vec3(1., .86, .62);
  vec3 night = vec3(1., .58, .24) * (max(lamp.x, lamp.y) * 1.7 + max(exp(-off.x * 12.) * (.5 + big.x), exp(-off.y * 12.) * (.5 + big.y)) * .2)
    + mix(tail, head, step(0., side.x)) * cars.x * 1.7 + mix(tail, head, step(0., side.y)) * cars.y * 1.7;
  // 블록 안의 골목과 마당 — 멀리서도 알알이 남는 작은 불빛
  vec2 q = p * .55, k = floor(q);
  float dot2 = smoothstep(.34 + px * 3., .04, length(fract(q) - .5 - (vec2(hash2(k), hash2(k + 9.)) - .5) * .5));
  night += mix(vec3(1., .62, .27), COOL, step(.82, hash2(k + 2.))) * dot2 * step(.52, hash2(k + 5.)) * 1.5;
  // 길마다 밝기가 다르다
  night *= (.55 + .6 * hash2(way + 3.)) * (uSide > .5 ? .72 : 1.);
  float town = (1. - hill) * smoothstep(1., 5., bank) * smoothstep(940., 860., length(p));
  c += night * town * .8;
  // 산허리의 길과 산자락의 집들 — 불빛이 띄엄띄엄 이어진다
  float bend = high + 7. * n2(p * .045) + 3. * n2(p * .13);
  float path = smoothstep(.55, .12, abs(fract(bend / 17.) - .5) * 17.) * step(length(p - vec2(${f(NAMSAN.u)}, ${f(NAMSAN.v)})), ${f(NAMSAN.r)} * 1.1);
  c += vec3(1., .5, .17) * path * hill * smoothstep(.55, .9, n2(p * .55)) * .5;
  c += vec3(1., .55, .22) * hill * dot2 * step(.5, hash2(k + 5.)) * smoothstep(17., 5., high) * smoothstep(.35, .6, n2(p * .08)) * 1.1;

  // 강 — 지평선의 빛과 물가의 불빛이 길게 번진다
  if (bank < 1.) {
    vec3 w = normalize(n + (vec3(n2(p * .9 + uTime * .25), 0., n2(p * .9 + 30. - uTime * .2)) - .5) * vec3(.1, 0., .1));
    float gleam = .5 + .5 * n2(vec2(p.x * .8, p.y * .16 + uTime * .3));
    vec3 sea = air(reflect(-v, w)) * (.3 + .6 * pow(1. - max(dot(w, v), 0.), 3.)) + vec3(1., .55, .22) * exp(bank * .16) * gleam * smoothstep(.45, .8, n2(vec2(p.x * .32, 3.))) * 1.1;
    c = mix(sea + fire(vWorld, w) * .12, c, smoothstep(-.6, .8, bank));
  }
  if (uSide > .5 && uAway > .01) {
    // 거리가 드러나기 전과 도시의 끝에서는 멀리서 본 겉으로 이어진다
    float built = smoothstep(.05, .85, uCity) * smoothstep(970., 800., length(p) + 160. * (n2(p / 90.) - .5));
    if (built < 1.) {
      vec3 out_ = normalize(vWorld - uCore);
      float slant = max(dot(out_, v), .07);
      c = mix(globe(p - vec2(0., ${f(NAMSAN.v)}), out_, v, far / uPx / slant), c, built);
    }
  }
  gl_FragColor = give(haze(c, vWorld), 1.);
}
`;

/** 건물의 덩어리 하나. LOFT = 롯데월드타워의 몸통, ROUND = 둥근 몸통 */
export const houseVertex = /* glsl */ `
${BASE}
attribute vec3 aAt;
attribute vec4 aSeed, aForm;
varying vec3 vWorld, vTurn;
varying vec2 vRoof;
varying vec4 vWall;
flat varying vec4 vHouse;
varying vec3 vSize;
void main() {
  float turn = fract(aForm.z) * 3.14159265, ca = cos(turn), sa = sin(turn);
  float rise = position.z + .5;
  vec2 grow = mix(vec2(1.), aForm.xy, rise), lean = 1. - aForm.xy;
  vec2 p = position.xy * aSeed.xy * grow;
  vRoof = position.xy;
  // 비스듬한 벽은 그만큼 위를 본다
  vec3 n = normalize(vec3(normal.xy, normal.z + dot(abs(normal.xy), lean * aSeed.xy) * .5 / aSeed.z));
#ifdef LOFT
  n = normalize(normal / aSeed.xyz);
#endif
  vWorld = place(aAt + vec3(p.x * ca - p.y * sa, p.x * sa + p.y * ca, rise * aSeed.z));
  vTurn = facing(vec3(n.x * ca - n.y * sa, n.x * sa + n.y * ca, n.z));
  float half_ = abs(normal.x) > .5 ? aSeed.y * grow.y * .5 : aSeed.x * grow.x * .5, along = abs(normal.x) > .5 ? p.y : p.x;
#ifdef ROUND
  along = atan(position.y, position.x) * aSeed.x * .5; half_ = 99.;
#endif
#ifdef LOFT
  along = uv.x * aSeed.x; half_ = uv.y * aSeed.x;
#endif
  // 벽을 따라 잰 자리 · 건물 바닥부터의 높이 · 모서리까지 · 덩어리 바닥부터의 높이
  vWall = vec4(along, aForm.w + rise * aSeed.z, half_, rise * aSeed.z);
  vHouse = vec4(aSeed.w, aSeed.z, floor(aForm.z), normal.z);
  vSize = vec3(aSeed.xy * grow, aForm.w);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.);
}
`;

export const houseFragment = /* glsl */ `
${INK}
varying vec3 vWorld, vTurn;
varying vec2 vRoof;
varying vec4 vWall;
flat varying vec4 vHouse;
varying vec3 vSize;
vec3 gFire, gCool;
/** 벽이 받는 빛 — 지평선의 주황 s, 하늘의 푸른 빛 a, 터지는 불빛 */
vec3 day(float s, float a) { return WARM * s * .62 + gCool * a * .8 + gFire; }
/** 줄무늬 하나 — 점보다 가늘어지면 고른 값으로 풀린다 */
float bar(float x, float w) {
  float px = fwidth(x), f = abs(fract(x) - .5) * 2.;
  return mix(smoothstep(1. - w - px * 1.5, 1. - w + px * 1.5, f), w, smoothstep(.35, 1., px));
}
/** 유리에 비친 둘레 — 가운데는 밝은 지평선, 위아래는 두 도시의 불빛 */
vec3 around(vec3 r, float id) {
  float spots = n2(r.xz * 14. / (abs(r.y) + .25) + id * 30.);
  return air(r) + vec3(1., .56, .24) * smoothstep(.12, .5, abs(r.y)) * smoothstep(.5, .85, spots) * .5;
}
/** 창이 점보다 작아지면 몇 칸을 묶어 하나의 불빛으로 — 멀어도 도시가 알알이 반짝인다 */
vec3 sparks(vec2 g, vec2 px, float id, float busy) {
  float lv = max(0., ceil(log2(max(px.x, px.y) * 2.1)));
  vec2 q = g / exp2(lv), k = floor(q);
  float on = step(1. - busy, hash2(k + floor(id * 700.) + lv * 13.));
  vec3 c = mix(vec3(1., .5, .17), vec3(.7, .88, 1.), step(.86, hash2(k + 7. + id * 90.)));
  return c * on * smoothstep(.62, .12, length(fract(q) - .5)) * (.25 + 2.1 * pow(hash2(k + 40.), 3.));
}
void main() {
  float id = vHouse.x, tall = vHouse.y;
  int skin = int(vHouse.z + .5);
  vec3 eye = uEye - vWorld;
  float far = length(eye);
  vec3 n = normalize(vTurn), v = eye / far;
  if (dot(n, v) < 0.) n = -n;
  gFire = fire(vWorld, n);
  // 하늘 쪽(두 도시 사이)을 보는 면이 더 밝다
  float open = uSide > .5 ? -n.y : n.y;
  gCool = (vec3(.46, .66, .76) * (.62 + .38 * open) + vec3(.3, .16, .08) * (1. - abs(n.y))) * (1. - .55 * uGold) * evening(vWorld);
  float sun = max(dot(n, BEAM), 0.) + .35 * max(1. - abs(n.z) - abs(n.y), 0.);
  vec3 tint = fract(id * 7.3) < .4 ? vec3(.2, .17, .14) : fract(id * 7.3) < .7 ? vec3(.15, .16, .18) : vec3(.21, .2, .185);
  tint *= .65 + .7 * fract(id * 13.7);
  vec3 lampy = fract(id * 9.7) < .66 ? vec3(1., .58, .24) : fract(id * 9.7) < .88 ? vec3(.55, .84, 1.) : vec3(1., .3, .22);
  bool wall = abs(vHouse.w) < .5;
  float z = vWall.y, corner = vWall.z - abs(vWall.x);
  vec3 c, glow = vec3(0.);

#ifdef LOFT
  {
    // 롯데월드타워 — 은빛 유리와 흰 세로살, 갈라진 꼭대기의 등불, 이음선의 빛
    float up = clamp(vWall.w / tall, 0., 1.), seam = vWall.z;
    vec2 g = vec2(vWall.x / .5, z / .72), k = floor(g), f = fract(g), px = fwidth(g);
    float soft = smoothstep(.4, 1.05, max(px.x, px.y)), crown = smoothstep(.855, .875, up);
    float fin = bar(g.x, .2), slab = bar(g.y, .2);
    float belt = max(step(abs(up - .335), .008), max(step(abs(up - .585), .008), step(abs(up - .845), .009)));
    float fres = .14 + .86 * pow(1. - max(dot(n, v), 0.), 3.);
    vec3 glass = vec3(.022, .028, .038) + around(reflect(-v, n), .37) * (.4 + .8 * fres) * vec3(.86, .97, 1.08);
    vec3 silver = vec3(.4, .42, .45) * day(sun * 1.6, .55);
    c = mix(mix(glass, silver * .55, slab * .7), silver, fin * .85);
    c = mix(c, silver * .35 * (.6 + .8 * bar(z * 5., .5)), belt * (1. - crown));
    float party = hash2(vec2(k.y, 5.)), wing = hash2(vec2(floor(g.x / 6.), floor(k.y / 2.) + 9.));
    float busy = .1 + .45 * step(.8, party) + .32 * step(.72, wing), on = mix(step(1. - busy, hash2(k + 17.)), busy, soft);
    vec3 warm = mix(vec3(1., .7, .38), vec3(.84, .92, 1.), step(.55, party));
    glow += warm * on * (1. - fin) * (1. - slab) * (1. - belt) * (1. - crown) * (.25 + .75 * smoothstep(.1, .9, f.y)) * 1.1;
    glow += sparks(g, px, id, .3) * soft * (1. - crown) * 1.4;
    glow += vec3(.75, .88, 1.) * belt * (1. - crown) * bar(g.x, .5) * .8;
    // 이음선 — 바닥에서 꼭대기까지 한 줄의 빛, 위로 갈수록 밝다
    glow += vec3(.9, .95, 1.) * smoothstep(.5, .05, abs(seam)) * (.5 + 2. * up * up) * step(0., seam);
    // 등불 — 비스듬히 엇갈린 뼈대 사이로 안의 빛이 새어 나온다
    float net = max(max(bar((vWall.x * .62 + z) / 2.2, .13), bar((vWall.x * .62 - z) / 2.2, .13)), .6 * bar(z / .55, .35));
    vec3 lantern = mix(vec3(1., .84, .62), vec3(.86, .92, 1.), smoothstep(.87, 1., up));
    c = mix(c, silver * (.1 + .4 * net), crown);
    glow += lantern * crown * (.5 + .9 * smoothstep(.88, 1., up)) * (1. - .8 * net);
    if (seam < 0.) { c = silver * .3; glow = lantern * mix(.1, .9, crown) * (.6 + .4 * bar(z / .72, .6)); }
    if (vHouse.w > .9) glow = lantern * .9;
    glow += vec3(1., .6, .3) * exp(-max(z, 0.) / 4.) * .5;
  }
#else
  if (skin == 12) {
    // 먼 건물 — 창은 묶인 불빛으로만
    if (wall) {
      vec2 g = vec2(vWall.x / .62, z / .72), px = fwidth(g);
      c = tint * .62 * day(sun * 1.3, .3) * (.8 + .4 * bar(g.x / 3., .4));
      glow += sparks(g, px, id, .16 + .3 * fract(id * 5.9)) * 1.5;
      glow += lampy * smoothstep(1.1, .5, tall - vWall.w) * step(18., tall) * step(.62, fract(id * 17.1)) * 1.1;
      glow += vec3(1., .5, .18) * exp(-max(z, 0.) / 5.) * .3;
    } else c = tint * .5 * day(sun, .5);
  } else if (wall && skin <= 4) {
    // 층과 칸 — 겉마다 칸의 폭과 창의 크기가 다르다
    float bay = skin == 0 ? .42 : skin == 1 ? .58 : skin == 2 ? 1.5 : skin == 3 ? .5 : .8, floorH = skin == 4 ? .5 : .74;
    vec2 g = vec2(vWall.x / bay + .5, z / floorH), k = floor(g), f = fract(g);
    vec2 px = fwidth(g);
    float soft = smoothstep(.4, 1.05, max(px.x, px.y));
    vec4 hole = skin == 0 ? vec4(.05, .95, .1, .97) : skin == 1 ? vec4(.22, .78, .24, .82) : skin == 2 ? vec4(.02, .98, .36, .9) : skin == 3 ? vec4(.24, .9, .14, .9) : vec4(.1, .9, .3, .9);
    vec2 lo = smoothstep(hole.xz - px, hole.xz + px, f), hi = smoothstep(hole.yw + px, hole.yw - px, f);
    float pane = mix(lo.x * lo.y * hi.x * hi.y, (hole.y - hole.x) * (hole.w - hole.z), soft);
    // 모서리 기둥 · 기계층 · 1층
    float post = smoothstep(.2, .1, corner), plant = skin == 4 ? 0. : step(.93, fract((k.y + floor(id * 9.)) / 15.)), lobby = step(z, 1.7);
    pane *= (1. - post) * (1. - plant * .85);
    // 아파트의 옆벽은 창 없이 비워 두고 위쪽에 단지의 색띠를 두른다
    bool blank = skin == 4 && vWall.z < 1.3 && vSize.x + vSize.y > 5.;
    if (skin == 4) { lobby = 0.; post *= .4; if (blank) pane *= step(abs(vWall.x), .16) * .8; }
    // 벽 — 기둥은 튀어나와 밝고, 창 바로 위는 그늘진다
    float rib = skin == 3 ? bar(g.x, .24) : skin == 0 ? bar(g.x / 4., .05) : 0.;
    float slab = skin == 2 || skin == 4 ? smoothstep(.3, .1, f.y) * (1. - soft) : 0.;
    vec3 paint = mix(vec3(.26, .25, .235), vec3(.24, .22, .18), fract(id * 7.3));
    vec3 stone = (skin == 4 ? paint : skin == 0 ? tint * .5 : tint * .85) * (.8 + .35 * n2(vec2(vWall.x, z) * .9 + id * 70.));
    c = stone * day(sun * 1.7, .32) * (1. + .5 * rib + .5 * slab + .35 * post);
    c *= 1. - .6 * plant * bar(z * 6., .5);
    float shade = (1. - soft) * smoothstep(hole.w - .22, hole.w, f.y);
    // 유리 — 어두운 속에 둘레가 비친다
    float fres = .1 + .9 * pow(1. - max(dot(n, v), 0.), 4.);
    vec3 wob = (vec3(hash2(k + id * 300.), hash2(k + 31.), hash2(k + 57.)) - .5) * .05 * (1. - soft);
    vec3 pic = vec3(.012, .017, .026) + around(reflect(-v, normalize(n + wob)), id) * (skin == 0 ? .3 + fres : .12 + .6 * fres) * mix(vec3(1.), vec3(.7, .95, 1.1), fract(id * 4.1)) + gFire * .06;
    c = mix(c, pic * (1. - .6 * shade), pane);
    // 불 켜진 창 — 층마다, 칸 묶음마다 다르게 모여 켜진다
    float party = hash2(vec2(k.y, floor(id * 700.))), wing = hash2(vec2(floor(g.x / 5.), k.y + id * 500.));
    float busy = (skin == 4 ? .32 : .08 + .34 * pow(fract(id * 5.9), 2.)) + .5 * step(.88, party) + .2 * step(.66, wing) - .2 * (evening(vWorld) - 1.);
    float on = mix(step(1. - busy, hash2(k + floor(id * 900.))), busy * .45, soft), dim = mix(.35 + .9 * hash2(k + 40.), .8, soft);
    vec3 warm = mix(vec3(1., .52, .19), vec3(.72, .88, 1.), step(.8, mix(hash2(vec2(k.y, id * 90.)), hash2(k + 7.), skin == 4 ? 1. : .3)));
    // 방 안의 천장등 — 창 위쪽이 밝고 아래로 어두워진다
    float room = mix(.45 + .75 * smoothstep(hole.z, hole.w, f.y), .85, soft);
    glow += warm * pane * on * dim * room * 1.5;
    glow += sparks(g, px, id, .14 + busy * .4) * soft * (blank ? 0. : 1.) * 1.25;
    glow += vec3(1., .7, .36) * lobby * (.35 + .65 * bar(vWall.x / .8, .7)) * (1. - post) * 1.3;
    if (skin == 4) {
      // 베란다 난간과 단지의 색띠
      float rail = smoothstep(.36, .32, f.y) * (1. - soft) * step(fract(g.x * .5), .5) * (blank ? 0. : 1.);
      c = mix(c, paint * day(sun * 1.8, .45), rail * .8);
      vec3 hue = fract(id * 5.1) < .35 ? vec3(.05, .13, .24) : fract(id * 5.1) < .7 ? vec3(.24, .1, .05) : vec3(.05, .17, .13);
      float band = blank ? step(tall - 2.6, vWall.w) * step(vWall.w, tall - 1.1) : step(tall - .5, vWall.w);
      c = mix(c, hue * day(sun * 1.8, .5), band * .8);
    }
    // 물러난 층의 발치에서 올려 비추는 불빛
    float set = skin == 4 ? 0. : step(.5, vSize.z);
    glow += lampy * set * exp(-vWall.w / 2.2) * .5 * (.5 + .5 * rib) * step(.5, fract(id * 3.7));
    c *= mix(1., .55 + .45 * smoothstep(0., 1.2, vWall.w), set);
    // 모서리를 따라 선 불빛 줄 · 꼭대기 테두리 · 거리에서 올라온 빛
    glow += lampy * smoothstep(.09, .03, corner) * step(.78, fract(id * 31.7)) * step(12., tall) * 1.3;
    glow += lampy * smoothstep(.34, .2, tall - vWall.w) * step(9., tall) * step(.45, fract(id * 17.1)) * 1.;
    glow += vec3(1., .5, .18) * exp(-max(z, 0.) / 3.2) * .34;
  } else if (skin == 6) {
    c = tint * day(sun, .25);
    float fin = wall ? .5 + .5 * bar(vWall.x / .3, .55) : .5;
    // 큰 왕관은 아래에서 올려 비춘 돌, 작은 띠와 등은 스스로 빛난다
    bool crown = tall > 2.2 && vSize.z > 2. && vWall.z < 90. && tall < 14. && vSize.x > 1.5;
    // 윗면은 테두리만 빛난다
    if (!wall && vSize.x > 1.2) {
      vec2 rim2 = vSize.xy * .5 - abs(vRoof * vSize.xy);
      fin = .06 + .7 * smoothstep(.3, .05, min(rim2.x, rim2.y));
    }
    glow += lampy * (crown ? (.15 + .8 * exp(-vWall.w / tall * 2.6)) * (.25 + .75 * bar(vWall.x / .42, .5)) : fin * 1.35);
    // 첨탑 끝에서 천천히 깜박이는 붉은 등
    if (vSize.x < 1.2) glow += vec3(1., .1, .05) * smoothstep(.72, 1., vWall.w / tall) * (1.8 + 1.4 * sin(uTime * 2.6 + id * 40.));
  } else if (skin == 7) {
    // 다리와 헬기장
    c = vec3(.075, .08, .09) * day(sun * 1.5, .5);
#ifdef ROUND
    float r = length(vRoof) * 2.;
    float ring = smoothstep(.05, .02, abs(r - .74)), h = max(step(abs(abs(vRoof.x) - .13), .025) * step(abs(vRoof.y), .18), step(abs(vRoof.y), .025) * step(abs(vRoof.x), .13));
    c += vec3(.9, .8, .5) * max(ring, h) * (wall ? 0. : 1.) * .5;
    glow += vec3(.4, 1., .6) * step(.93, r) * step(.6, bar(atan(vRoof.y, vRoof.x) * 1.91, .4)) * .7;
#else
    float lane = vRoof.x * 2., along = vRoof.y * vSize.y;
    glow += (lane > 0. ? vec3(1., .16, .07) : vec3(1., .86, .6)) * smoothstep(.4, .95, sin(along * 1.7 + uTime * 3. * sign(lane))) * smoothstep(.4, .1, abs(abs(lane) - .45)) * 1.5 * (wall ? 0. : 1.);
    glow += vec3(1., .62, .26) * (wall ? 1. : smoothstep(.8, .95, abs(lane))) * bar(along / 1.8, .34) * 1.7;
#endif
  } else if (skin == 13) {
    // 다리를 매단 줄 — 사이는 비어 있다
    if (bar(vWall.x / 1.4 + vWall.w * .05, .16) < .4) discard;
    c = vec3(.3, .29, .26) * day(sun * 1.5, .6);
    glow += vec3(1., .74, .42) * .35 * (1. - vWall.w / tall);
  } else if (skin == 8) {
    // 나무
    c = vec3(.022, .036, .024) * (.4 + 1.5 * n2(vWall.xy * 1.3 + id * 60.)) * day(sun * 1.8, .6);
  } else if (skin == 11) {
    // 남산의 탑 — 아래에서 올려 비춘 흰 몸통, 붉고 흰 안테나
    if (id > .5) {
      float red = step(.5, fract(vWall.w / 2.5 + .1));
      vec3 paint = mix(vec3(.6, .56, .5), vec3(.5, .06, .03), red);
      float lattice = .55 + .45 * max(bar((vWall.x + vWall.w) / .5, .4), bar((vWall.x - vWall.w) / .5, .4));
      c = paint * day(sun * 1.6 + .2, .55) * lattice;
      glow += paint * .55;
    } else {
      c = vec3(.42, .41, .39) * day(sun * 1.7, .5) * (.85 + .2 * n2(vec2(vWall.x * 2., vWall.w * .3)));
      glow += vec3(.5, .78, 1.) * (.16 + .75 * exp(-vWall.w / 5.)) * (wall ? 1. : .3);
    }
  } else if (skin == 10) {
    // 낮은 집 — 붉은 벽돌, 초록 방수 옥상
    vec3 brick = fract(id * 7.7) < .55 ? vec3(.17, .075, .05) : fract(id * 7.7) < .8 ? vec3(.2, .16, .12) : vec3(.19, .185, .175);
    if (wall) {
      vec2 g = vec2(vWall.x / .72 + .5, z / .62), k = floor(g), f = fract(g), px = fwidth(g);
      float soft = smoothstep(.4, 1.05, max(px.x, px.y));
      float pane = mix(step(.24, f.x) * step(f.x, .76) * step(.3, f.y) * step(f.y, .82), .27, soft) * step(.12, corner);
      c = brick * day(sun * 1.8, .36) * (.85 + .3 * bar(z / .62, .12)) * (1. - .8 * pane);
      glow += mix(vec3(1., .64, .3), vec3(.85, .92, 1.), step(.8, hash2(k + 7.))) * pane * mix(step(.56, hash2(k + floor(id * 900.))), .3, soft) * 1.5;
      glow += sparks(g, px, id, .3) * soft;
      glow += vec3(1., .5, .18) * exp(-max(z, 0.) / 1.6) * .34;
    } else {
      vec2 q = vRoof * vSize.xy, edge = vSize.xy * .5 - abs(q);
      c = (fract(id * 23.) < .62 ? vec3(.035, .1, .06) : vec3(.12, .118, .11)) * (.7 + .6 * n2(q * 1.8 + id * 90.));
      c = mix(c, brick * 1.4, smoothstep(.16, .1, min(edge.x, edge.y))) * day(sun * 1.8, 1.);
      glow += vec3(1., .56, .22) * smoothstep(.5, .0, length(q - (vec2(fract(id * 5.3), fract(id * 9.1)) - .5) * vSize.xy * .7)) * step(.55, fract(id * 61.)) * 1.5;
    }
  } else {
    // 옥상과 설비
    vec2 q = vRoof * vSize.xy;
    vec2 edge = vSize.xy * .5 - abs(q);
    float rim = wall ? 1. : min(edge.x, edge.y);
#ifdef ROUND
    if (!wall) rim = vSize.x * (.5 - length(vRoof));
#endif
    c = (wall ? vec3(.15, .145, .135) : mix(vec3(.085, .09, .098), vec3(.23, .215, .19), fract(id * 41.))) * day(sun * 1.7, wall ? .5 : .8);
    if (wall) {
      // 환기 창살
      c *= .72 + .5 * bar(vWall.w / .16, .5) * step(.12, corner);
      c *= .6 + .4 * smoothstep(0., .5, vWall.w);
    } else {
      // 방수판의 이음매, 얼룩, 배관, 난간 안쪽의 그늘
      c *= .7 + .6 * n2(q * 1.6 + id * 90.);
      c *= 1. - .35 * max(bar(q.x / 1.3, .05), bar(q.y / 1.3, .05));
      c *= .5 + .5 * smoothstep(.1, .8, rim);
      c += tint * day(1., .6) * .5 * smoothstep(.16, .1, rim);
      glow += lampy * smoothstep(.16, .1, rim) * step(.45, fract(id * 17.1)) * step(14., tall) * .5;
      glow += vec3(1., .7, .38) * smoothstep(.4, .0, length(abs(q) - vSize.xy * .36)) * step(3., vSize.x) * 1.1;
    }
  }
#endif
  // 금빛 구름이 차오르면 창의 불빛은 그 속에 묻힌다
  glow *= .72 * (1. - .6 * uGold);
#ifdef LOFT
  // 멀리 있는 롯데월드타워의 불빛은 안개를 뚫고 온다
  gl_FragColor = give(uSide > .5 && uAway > .01 ? haze(c + glow, vWorld) : haze(c, vWorld) + glow * through(vWorld) * 1.15, 1.);
#else
  gl_FragColor = give(haze(c + glow, vWorld), 1.);
#endif
}
`;
