import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, FogExp2, Group, Mesh, MeshBasicMaterial, PerspectiveCamera,
  PlaneGeometry, Points, SRGBColorSpace, Scene, ShaderMaterial, TextureLoader, Vector2, Vector3, Vector4, WebGLRenderer, type Texture,
} from 'three';
import { NOISE, worldVertex } from '../spring/shaders';
import type { Show } from './shows';
import { BACK, GAP, HALL_H, HALL_W, HANG, HANG_END, hallLength, placeOf, sizeOf } from './walk';

/** 멀리 갈수록 어둠에 잠기는 정도 */
const DENSE = 0.05;

/** 벽·천장 — 그림마다 위에서 내려오는 빛, 바닥을 따라가는 선, 천장 가운데의 긴 빛 */
const surfaceFragment = /* glsl */ `
uniform vec3 uWall, uGlow, uFog;
uniform float uDense, uKind, uFirst, uGap, uRows, uH, uHang, uHangEnd, uShow;
uniform vec2 uFrame;
uniform float uWarm[ROWS];
varying vec3 vWorld;
${NOISE}
/** 그림 속의 것을 찾은 자리는 조명이 따뜻해진다 */
const vec3 EMBER = vec3(.5, .25, .07);
/** 액자가 벽에 드리운 그림자 — 조명이 위에 있어 아래로 길다 */
float shade(vec2 d, vec2 half_) {
  vec2 q = abs(d + vec2(0., .1)) - half_;
  float out_ = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
  return 1. - .72 * exp(-max(out_, 0.) * mix(26., 7., smoothstep(.2, -1., d.y)));
}
vec3 lamp(vec3 cold, float warm) { return mix(cold, EMBER, warm * .85); }
void main() {
  float y = abs(vWorld.y); // 바닥 아래쪽은 바닥에 비친 모습
  float far = length(vWorld - cameraPosition);
  float near = exp(-far * .22);
  // 손으로 바른 벽 — 넓은 얼룩, 흙손 자국, 가까이서만 보이는 잔 섬유
  vec3 hand = vWorld * vec3(1.4, 7., 1.4);
  float grain = .84 + .2 * fbm(vWorld * 1.7) + .16 * noise(hand + noise(vWorld * 2.) * 3.) + near * (.34 * (noise(vWorld * vec3(38., 90., 38.)) - .5) + .2 * (noise(vWorld * 150.) - .5));
  vec3 col;
  if (uKind < .5) {
    float zz = -vWorld.z - uFirst;
    float row = clamp(floor(zz / uGap + .5), 0., uRows - 1.);
    float dz = zz - row * uGap;
    float dark = shade(vec2(dz, y - uHang), uFrame);
    float wide = .5 + .5 * (uH - y);
    float pool = exp(-dz * dz / (wide * wide)) * (.2 + .8 * smoothstep(-.5, uH, y));
    // 이웃한 조명 사이에서는 따뜻함이 서서히 바뀐다
    float f = clamp(zz / uGap, 0., uRows - 1.);
    float warm = mix(uWarm[int(f)], uWarm[min(int(f) + 1, ROWS - 1)], smoothstep(.3, .7, fract(f)));
    col = grain * (uWall * .3 * (1. - .4 * warm) + lamp(uWall * 3.4 * uGlow, warm) * pool) * dark + uGlow * smoothstep(.06, 0., y) * .55;
  } else if (uKind < 1.5) {
    vec2 d = vec2(vWorld.x, y - uHangEnd);
    float pool = exp(-dot(d, d) / 7.);
    float dark = shade(d, vec2(2.47, 1.8));
    col = grain * (uWall * .36 + lamp(uWall * 3.6 * uGlow, uWarm[0]) * pool) * dark + uGlow * smoothstep(.06, 0., y) * .55;
  } else if (uKind < 2.5) {
    col = uWall * grain * .1 + uGlow * (smoothstep(.075, .05, abs(vWorld.x)) + exp(-vWorld.x * vWorld.x * 2.5) * .09);
  } else {
    col = uWall * grain * .14;
  }
  gl_FragColor = vec4(mix(uFog, col, exp(-far * far * uDense * uDense)) * uShow, 1.);
}
`;

/** 바닥 — 길게 깐 짙은 마루. 비스듬히 볼수록 벽과 그림이 더 또렷이 비친다 */
const floorFragment = /* glsl */ `
uniform vec3 uWall, uFog;
uniform float uDense, uShow, uL, uWave, uCalm;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  float graze = pow(1. - abs(eye.y) / far, 3.);
  // 널 한 장마다 결과 빛깔이 조금씩 다르고, 이음매가 어긋난다
  float near = exp(-far * .2);
  float lane = floor(vWorld.x / .19);
  float own = hash(vec3(lane, 3., 1.));
  float run = vWorld.z / 2.3 + own * 7.;
  float board = hash(vec3(lane, floor(run), 5.));
  float seam = smoothstep(.006, .001, min(abs(fract(vWorld.x / .19 + .5) - .5) * .19, abs(fract(run + .5) - .5) * 2.3)) * exp(-far * .16);
  float warp = noise(vec3(vWorld.x * 6., vWorld.z * .9, board * 40.));
  float vein = noise(vec3(vWorld.x * 60. + warp * 9., vWorld.z * 1.6, board * 20.));
  float joint = seam;
  vec3 plank = uWall * (.07 + .07 * board) + vec3(.03, .018, .01) * (.4 + .6 * board) * (.55 + .9 * vein * near);
  vec3 col = mix(uFog, plank, exp(-far * far * uDense * uDense)) * (1. - joint * .8);
  // 다 찾으면 끝 벽의 파도에서 빛의 물결이 밀려온다. 움직임을 줄인 화면에서는 바닥 전체가 밝아졌다 잦아든다
  float back = uWave * 4.2 - (vWorld.z + uL); // 물마루가 지나간 뒤의 거리
  float swell = .35 * sin(vWorld.x * 1.7 + uWave) + .15 * sin(vWorld.x * 4.1 - uWave * 2.);
  // 판화의 파도처럼 — 물마루 끝이 갈고리 모양 거품으로 갈라지고, 뒤로 남빛 줄무늬가 따라온다
  float claw = abs(sin(vWorld.x * 5.3 + 2. * noise(vec3(vWorld.x * 2., uWave * .7, 1.)))) * .34 + abs(sin(vWorld.x * 13. + uWave * 1.3)) * .13 + .16 * noise(vec3(vWorld.xz * 9., uWave));
  float d = back + swell + claw;
  float edge = smoothstep(0., .03, d) * smoothstep(.5 + claw, .16, d);
  float froth = edge * (.42 + .58 * smoothstep(.3, .62, fbm(vec3(vWorld.xz * 15. + 2. * noise(vec3(vWorld.xz * 6., 3.)), uWave * .9)) + .25 * (noise(vec3(vWorld.xz * 70., uWave)) - .5)));
  float bands = smoothstep(.25, .5, d) * smoothstep(4.2, .6, d) * smoothstep(.55, .85, sin((d + .22 * sin(vWorld.x * 2.3 + d) + .1 * noise(vec3(vWorld.xz * 3., 6.))) * 19.) * .5 + .5);
  float body = smoothstep(.1, .5, d) * exp(-max(d, 0.) * .55);
  // 물마루 앞으로 튀는 물방울
  vec2 cell = floor(vWorld.xz * 9. - vec2(0., uWave * 9.)), f = fract(vWorld.xz * 9. - vec2(0., uWave * 9.)) - .5;
  float pick = hash(vec3(cell, 2.));
  float spray = step(.72, pick) * smoothstep(.05 + .22 * (pick - .72) / .28, .02, length(f)) * smoothstep(-1.5, -.1, d) * step(d, .02);
  float live = exp(-uWave * .1) * (1. - uCalm);
  vec3 sea = (vec3(.93, .95, .9) * (froth + spray * .8) + vec3(.12, .27, .5) * body * .55 + vec3(.5, .68, .84) * bands * .34) * live
    + vec3(.4, .55, .72) * sin(3.1416 * min(uWave / 6., 1.)) * .35 * uCalm;
  float over = min(1., max(sea.r, max(sea.g, sea.b)));
  gl_FragColor = vec4((col * (1. - over) + sea) * uShow, max(mix(.8, .34, graze) + joint * .12, over));
}
`;

const dustVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uH, uL, uBack, uW, uPixel, uDense, uShow;
uniform vec4 uFound;
varying float vLight, vGold;
void main() {
  vec3 p = vec3((aSeed.x - .5) * uW * .92 + sin(uTime * .11 + aSeed.w * 40.) * .2,
                fract(aSeed.y - uTime * mix(.003, .009, aSeed.w)) * uH,
                mix(uBack, -uL, aSeed.z) + sin(uTime * .07 + aSeed.x * 30.) * .3);
  // 찾은 그림 둘레로 금가루가 피어올랐다 가라앉는다
  float t = uFound.w;
  float on = step(aSeed.w, .55) * smoothstep(0., .5, t) * smoothstep(6., 2.5, t);
  float a = aSeed.x * 6.28 + t * (.25 + .3 * aSeed.z);
  vec3 halo = uFound.xyz + vec3(0., (aSeed.y - .5) * .2 + t * .12 * aSeed.w, 0.);
  float side = sign(uFound.x);
  float r = 1.22 + .5 * aSeed.z; // 그림을 가리지 않게 액자 바깥에서만
  halo += abs(side) > .5 ? vec3(-side * (.12 + .3 * aSeed.w), sin(a) * r * .86, cos(a) * r) : vec3(cos(a) * r * 2.1, sin(a) * r * 1.5, .15 + .3 * aSeed.w);
  p = mix(p, halo, step(.001, on));
  vGold = on;
  vec4 mv = viewMatrix * vec4(p, 1.);
  float far = -mv.z;
  // 천장의 긴 빛 아래를 지날 때만 반짝인다
  vLight = (.08 + .92 * exp(-p.x * p.x * 2.2)) * (.5 + .5 * sin(uTime * mix(.4, 1.3, aSeed.x) + aSeed.y * 50.)) * exp(-far * far * uDense * uDense) * uShow;
  vLight = mix(vLight, (.35 + .65 * pow(.5 + .5 * sin(t * mix(3., 9., aSeed.x) + aSeed.y * 50.), 3.)) * 1.5 * uShow, vGold);
  gl_PointSize = clamp(uPixel * mix(.006, .016, aSeed.w) / max(far, .3), 1., 7.);
  gl_Position = projectionMatrix * mv;
}
`;

const dustFragment = /* glsl */ `
uniform vec3 uGlow;
varying float vLight, vGold;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(mix(uGlow, vec3(1., .74, .34), vGold) * vLight * .5 * exp(-d * d * 3.5) * smoothstep(1., .6, d), 1.);
}
`;

/** 액자와 대지 — 나뭇결이 네 모서리에서 비스듬히 만나고, 종이는 그림 둘레를 비스듬히 잘라 낸 단면이 보인다 */
const mountVertex = /* glsl */ `
varying vec2 vAt;
varying vec3 vWorld;
void main() {
  vAt = position.xy;
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const mountFragment = /* glsl */ `
uniform vec3 uWood, uPaper;
uniform vec2 uArt;
uniform float uPad, uRim, uLevel, uShow;
varying vec2 vAt;
varying vec3 vWorld;
${NOISE}
void main() {
  vec2 q = abs(vAt) - uArt;
  float d = max(q.x, q.y); // 그림 가장자리에서의 거리
  float far = length(cameraPosition - vWorld);
  float near = exp(-far * .3);
  float top = smoothstep(-uArt.y - uPad, uArt.y + uPad, vAt.y);
  vec3 col;
  if (d < uPad) {
    float fibre = noise(vec3(vAt * vec2(30., 90.), 1.)) * .5 + noise(vec3(vAt * 140., 2.)) * .5;
    col = uPaper * (.86 + .14 * top) * (1. - near * .1 * (fibre - .3));
    // 비스듬히 자른 단면: 위는 그늘, 아래는 빛
    float cut = smoothstep(.014, .011, d);
    bool flat_ = q.y > q.x;
    float lit = flat_ ? (vAt.y > 0. ? .62 : 1.12) : .88;
    col = mix(col, vec3(.96, .95, .92) * lit, cut);
    // 액자가 종이에 드리운 그늘
    float lid = uPad - d;
    col *= 1. - (flat_ && vAt.y > 0. ? .5 : .22) * exp(-lid * (flat_ && vAt.y > 0. ? 26. : 60.));
  } else {
    bool flat_ = q.y > q.x;
    vec2 g = flat_ ? vAt : vAt.yx;
    float t = (d - uPad) / uRim;
    float vein = noise(vec3(g.x * 3., g.y * 95. + 3. * noise(vec3(g * vec2(2., 9.), 4.)), flat_ ? 1. : 6.));
    float round_ = sin(clamp(t, 0., 1.) * 3.1416);
    float lit = flat_ ? (vAt.y > 0. ? 1.5 - t * .5 : .7) : .95;
    col = uWood * (.55 + .8 * vein) * (.5 + .9 * round_) * lit + uWood * 1.6 * smoothstep(.12, 0., abs(t - .3)) * lit * .5;
    col *= smoothstep(0., .008, abs(q.x - q.y)) * .3 + .7; // 모서리 이음매
  }
  gl_FragColor = vec4(col * uLevel * uShow, 1.);
}
`;

/** 천장 조명에서 그림으로 내려오는 빛기둥 */
const beamFragment = /* glsl */ `
uniform vec3 uGlow;
uniform float uTime, uShow, uDense, uHot;
varying vec2 vAt;
varying vec3 vWorld;
${NOISE}
void main() {
  float down = .5 - vAt.y;
  float half_ = mix(.05, .5, down);
  float x = vAt.x / half_;
  float far = length(cameraPosition - vWorld);
  float haze = .65 + .7 * noise(vec3(vWorld.xz * 1.8, vWorld.y * 1.8 - uTime * .06));
  float light = exp(-x * x * 2.6) * pow(1. - down, 1.4) * haze * exp(-far * far * uDense * uDense) * smoothstep(.6, 1.8, far);
  gl_FragColor = vec4(mix(uGlow, vec3(1., .7, .38), uHot) * light * (.12 + .06 * uHot) * uShow, 1.);
}
`;

interface Lit {
  material: MeshBasicMaterial;
  base: Color;
  texture?: Texture;
  ready: boolean;
  level: number;
}

/** 물결이 바닥을 다 지나간 뒤 */
const GONE = 60;

/** 긴 전시실 — 양쪽 벽과 끝 벽에 그림이 걸리고, 반들반들한 바닥에 비친다 */
export class Hall {
  readonly camera = new PerspectiveCamera(68, 1, 0.05, 80);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly shared: Record<string, { value: unknown }>;
  private readonly lit: Lit[] = [];
  /** 그림마다 조명이 따뜻해진 정도와, 따뜻해져야 하는지 */
  private readonly warm: { rows: number[]; row: number; on: boolean }[] = [];
  /** 방금 찾은 그림의 자리와 찾은 뒤 흐른 시간 */
  private readonly found = new Vector4(0, 0, 0, 99);
  private readonly beams: ShaderMaterial[] = [];
  private readonly mounts: { level: { value: number }; one: Lit }[] = [];
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, small: boolean, private readonly show: Show, calm: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    const sides = show.pieces.length - 1;
    this.shared = {
      uWall: { value: new Vector3(...show.wall) }, uGlow: { value: new Vector3(...show.glow) }, uFog: { value: new Vector3(...show.fog) },
      uDense: { value: DENSE }, uGap: { value: GAP }, uRows: { value: Math.ceil(sides / 2) }, uH: { value: HALL_H }, uHang: { value: HANG }, uHangEnd: { value: HANG_END }, uFrame: { value: new Vector2(1, 0.9) }, uFound: { value: this.found },
      uShow: { value: 0 }, uTime: { value: 0 }, uL: { value: hallLength(sides) }, uBack: { value: BACK }, uW: { value: HALL_W }, uPixel: { value: 1 },
      uWave: { value: GONE }, uCalm: { value: calm ? 1 : 0 },
    };
    const fog = new Color().setRGB(...show.fog, SRGBColorSpace);
    this.scene.background = fog;
    this.scene.fog = new FogExp2(fog, DENSE);
    this.build(sides, small ? 260 : 620);
    this.hang(sides);
  }

  private build(sides: number, dust: number) {
    const long = hallLength(sides) + BACK;
    const mid = (BACK - hallLength(sides)) / 2;
    const lamps = () => new Array<number>(Math.ceil(sides / 2)).fill(0);
    const [end0, left, right] = [lamps(), lamps(), lamps()];
    for (let i = 0; i <= sides; i += 1) this.warm.push({ rows: i === 0 ? end0 : i % 2 ? left : right, row: i ? Math.floor((i - 1) / 2) : 0, on: false });
    const face = (kind: number, warm = lamps(), first = 0) => new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: surfaceFragment, side: DoubleSide, defines: { ROWS: warm.length },
      uniforms: { ...this.shared, uKind: { value: kind }, uFirst: { value: first }, uWarm: { value: warm } },
    });
    // 벽과 천장은 바닥 아래로도 한 번 더 — 바닥에 비친 모습이 된다
    const wall = (side: number) => {
      const m = new Mesh(new PlaneGeometry(long, HALL_H * 2), side < 0 ? face(0, left, 3.2) : face(0, right, 3.2 + GAP / 2));
      m.position.set((side * HALL_W) / 2, 0, mid);
      m.rotation.y = -side * Math.PI / 2;
      return m;
    };
    const end = new Mesh(new PlaneGeometry(HALL_W, HALL_H * 2), face(1, end0));
    end.position.z = -hallLength(sides);
    const back = new Mesh(new PlaneGeometry(HALL_W, HALL_H * 2), face(3));
    back.position.z = BACK;
    const ceil = (y: number) => {
      const m = new Mesh(new PlaneGeometry(HALL_W, long), face(2));
      m.position.set(0, y, mid);
      m.rotation.x = Math.PI / 2;
      return m;
    };
    const floor = new Mesh(new PlaneGeometry(HALL_W, long), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: floorFragment, uniforms: this.shared, transparent: true, depthWrite: false, side: DoubleSide,
    }));
    floor.position.z = mid;
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = 2;

    const shape = new BufferGeometry();
    shape.setAttribute('position', new BufferAttribute(new Float32Array(dust * 3), 3));
    shape.setAttribute('aSeed', new BufferAttribute(new Float32Array(dust * 4).map(() => Math.random()), 4));
    const motes = new Points(shape, new ShaderMaterial({
      vertexShader: dustVertex, fragmentShader: dustFragment, uniforms: this.shared, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    motes.frustumCulled = false;
    motes.renderOrder = 3;
    this.scene.add(wall(-1), wall(1), end, back, ceil(HALL_H), ceil(-HALL_H), floor, motes);
  }

  /** 그림을 건다 — 액자, (판화는) 흰 여백, 그림 */
  private hang(sides: number) {
    const { show } = this;
    const sharp = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const loader = new TextureLoader();
    const paint = (base: Color, texture?: Texture) => {
      const material = new MeshBasicMaterial({ color: 0x000000, map: texture ?? null, side: DoubleSide });
      const one: Lit = { material, base, texture, ready: !texture, level: 0 };
      this.lit.push(one);
      return one;
    };
    const frame = paint(new Color().setRGB(...show.frame, SRGBColorSpace));
    const lens = paint(new Color().setRGB(1, 0.95, 0.85, SRGBColorSpace));
    const wood = new Vector3(...show.frame).multiplyScalar(show.mat ? 2.6 : 1.5);
    const fixtures = new Group();
    const all = new Group();
    show.pieces.forEach((piece, i) => {
      const at = placeOf(i, sides);
      const { w, h } = sizeOf(i, piece.ratio);
      const rim = i === 0 ? 0.07 : show.mat ? 0.03 : 0.085;
      const pad = show.mat ? (i === 0 ? 0.3 : 0.17) : 0;
      const one = paint(new Color(1, 1, 1));
      const texture = loader.load(`/exhibitions/${show.folder}/${i}.jpg`, () => { one.ready = true; });
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = sharp;
      one.texture = texture;
      one.material.map = texture;

      const g = new Group();
      g.add(new Mesh(new BoxGeometry(w + (pad + rim) * 2, h + (pad + rim) * 2, 0.05), frame.material));
      const level = { value: 0 };
      this.mounts.push({ level, one });
      const mount = new Mesh(new PlaneGeometry(w + (pad + rim) * 2, h + (pad + rim) * 2), new ShaderMaterial({
        vertexShader: mountVertex, fragmentShader: mountFragment, side: DoubleSide,
        uniforms: {
          uShow: this.shared.uShow, uLevel: level, uWood: { value: wood }, uPaper: { value: new Vector3(0.8, 0.78, 0.72) },
          uArt: { value: new Vector2(w / 2, h / 2) }, uPad: { value: pad }, uRim: { value: rim },
        },
      }));
      mount.position.z = 0.027;
      g.add(mount);
      const picture = new Mesh(new PlaneGeometry(w, h), one.material);
      picture.position.z = 0.03;
      g.add(picture);
      // 벽에서 조금 띄워 건다
      if (at.side) g.position.set(at.x - at.side * 0.04, HANG, at.z);
      else g.position.set(0, HANG_END, at.z + 0.04);
      g.rotation.y = -at.side * Math.PI / 2;
      all.add(g);

      // 천장에 매단 조명과 빛기둥
      const out = i === 0 ? 1.5 : 1.05;
      const from = at.side ? new Vector3(at.x - at.side * out, HALL_H - 0.16, at.z) : new Vector3(0, HALL_H - 0.16, at.z + out);
      const to = new Vector3(at.side ? at.x : 0, i === 0 ? HANG_END - 0.6 : HANG - 0.4, at.z);
      const way = to.clone().sub(from);
      const can = new Mesh(new CylinderGeometry(0.05, 0.062, 0.2, 14), frame.material);
      can.position.copy(from);
      can.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), way.clone().normalize());
      const eye = new Mesh(new CylinderGeometry(0.044, 0.044, 0.004, 14), lens.material);
      eye.position.y = -0.101;
      can.add(eye);
      const beam = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
        vertexShader: mountVertex, fragmentShader: beamFragment, side: DoubleSide, transparent: true, blending: AdditiveBlending, depthWrite: false,
        uniforms: { ...this.shared, uHot: { value: 0 } },
      }));
      this.beams.push(beam.material);
      beam.scale.set(i === 0 ? 5 : 2.4, way.length(), 1);
      beam.position.copy(from).addScaledVector(way, 0.5);
      // 벽을 따라 넓게, 비스듬히 기운 판
      beam.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), way.clone().normalize());
      if (at.side) beam.rotateY(Math.PI / 2);
      beam.renderOrder = 4;
      fixtures.add(can, beam);
    });
    const mirrored = all.clone();
    mirrored.scale.y = -1;
    this.scene.add(all, mirrored, fixtures);
  }

  /** 이 방에는 물이 없다 */
  touch() {}

  /** i번 그림의 조명을 따뜻하게 한다 — 나갈 때까지 남는다 */
  light(i: number) {
    this.warm[i].on = true;
    const p = placeOf(i, this.show.pieces.length - 1);
    this.found.set(p.x, p.side ? HANG : HANG_END, p.z, 0);
  }

  /** 끝 벽에서 입구로 빛의 물결을 보낸다 */
  wave() {
    this.shared.uWave.value = 0;
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 82 : 68;
    this.camera.updateProjectionMatrix();
    this.lens((height * ratio * this.scale) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
  }

  lens(px: number) {
    this.shared.uPixel.value = px;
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
      if (o instanceof Mesh || o instanceof Points) {
        seen.add(o.geometry);
        seen.add(o.material as ShaderMaterial);
      }
    });
    seen.forEach((s) => s.dispose());
    this.lit.forEach((l) => l.texture?.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // 여러 번 드나들어도 브라우저의 그래픽 자리를 차지하지 않게
  }

  draw(time: number, dt: number, show = true) {
    const u = this.shared;
    u.uShow.value = Math.min(1, (u.uShow.value as number) + dt / 1.2);
    // 받은 그림부터 천천히 밝아진다
    for (const l of this.lit) {
      if (l.ready && l.level < 1) l.level = Math.min(1, l.level + dt / 1.2);
      l.material.color.copy(l.base).multiplyScalar(l.level * (u.uShow.value as number));
    }
    this.mounts.forEach((m) => { m.level.value = m.one.level; });
    this.warm.forEach((w, i) => {
      if (!w.on) return;
      w.rows[w.row] = Math.min(1, w.rows[w.row] + dt / 1.6);
      this.beams[i].uniforms.uHot.value = w.rows[w.row];
    });
    this.found.w += dt;
    u.uWave.value = Math.min(GONE, (u.uWave.value as number) + dt);
    if (!show) return;
    u.uTime.value = time;
    this.renderer.render(this.scene, this.camera);
  }
}
