import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, FogExp2, Group, Mesh, MeshBasicMaterial, PerspectiveCamera,
  PlaneGeometry, Points, SRGBColorSpace, Scene, ShaderMaterial, TextureLoader, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { NOISE, worldVertex } from '../spring/shaders';
import type { Show } from './shows';
import { BACK, GAP, HALL_H, HALL_W, HANG, HANG_END, hallLength, placeOf, sizeOf } from './walk';

/** 멀리 갈수록 어둠에 잠기는 정도 */
const DENSE = 0.05;

/** 벽·천장 — 그림마다 위에서 내려오는 빛, 바닥을 따라가는 선, 천장 가운데의 긴 빛 */
const surfaceFragment = /* glsl */ `
uniform vec3 uWall, uGlow, uFog;
uniform float uDense, uKind, uFirst, uGap, uRows, uH, uHangEnd, uShow;
uniform float uWarm[ROWS];
varying vec3 vWorld;
${NOISE}
/** 그림 속의 것을 찾은 자리는 조명이 따뜻해진다 */
const vec3 EMBER = vec3(.5, .25, .07);
vec3 lamp(vec3 cold, float warm) { return mix(cold, EMBER, warm * .85); }
void main() {
  float y = abs(vWorld.y); // 바닥 아래쪽은 바닥에 비친 모습
  float grain = .88 + .24 * fbm(vWorld * 6.);
  vec3 col;
  if (uKind < .5) {
    float zz = -vWorld.z - uFirst;
    float row = clamp(floor(zz / uGap + .5), 0., uRows - 1.);
    float dz = zz - row * uGap;
    float wide = .5 + .5 * (uH - y);
    float pool = exp(-dz * dz / (wide * wide)) * (.2 + .8 * smoothstep(-.5, uH, y));
    // 이웃한 조명 사이에서는 따뜻함이 서서히 바뀐다
    float f = clamp(zz / uGap, 0., uRows - 1.);
    float warm = mix(uWarm[int(f)], uWarm[min(int(f) + 1, ROWS - 1)], smoothstep(.3, .7, fract(f)));
    col = grain * (uWall * .3 * (1. - .4 * warm) + lamp(uWall * 3.4 * uGlow, warm) * pool) + uGlow * smoothstep(.06, 0., y) * .55;
  } else if (uKind < 1.5) {
    vec2 d = vec2(vWorld.x, y - uHangEnd);
    float pool = exp(-dot(d, d) / 7.);
    col = grain * (uWall * .36 + lamp(uWall * 3.6 * uGlow, uWarm[0]) * pool) + uGlow * smoothstep(.06, 0., y) * .55;
  } else if (uKind < 2.5) {
    col = uWall * grain * .1 + uGlow * (smoothstep(.075, .05, abs(vWorld.x)) + exp(-vWorld.x * vWorld.x * 2.5) * .09);
  } else {
    col = uWall * grain * .14;
  }
  float far = length(vWorld - cameraPosition);
  gl_FragColor = vec4(mix(uFog, col, exp(-far * far * uDense * uDense)) * uShow, 1.);
}
`;

/** 바닥 — 반들반들한 돌. 비스듬히 볼수록 벽과 그림이 더 또렷이 비친다 */
const floorFragment = /* glsl */ `
uniform vec3 uWall, uFog;
uniform float uDense, uShow, uL, uWave, uCalm;
varying vec3 vWorld;
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  float graze = pow(1. - abs(eye.y) / far, 3.);
  vec2 tile = abs(fract(vWorld.xz / 1.4 + .5) - .5) * 1.4;
  float joint = smoothstep(.014, .004, min(tile.x, tile.y)) * exp(-far * .16);
  vec3 col = mix(uFog, uWall * .1, exp(-far * far * uDense * uDense)) * (1. - joint * .6);
  // 다 찾으면 끝 벽의 파도에서 빛의 물결이 밀려온다. 움직임을 줄인 화면에서는 바닥 전체가 밝아졌다 잦아든다
  float crest = vWorld.z + uL - uWave * 4.2 + .35 * sin(vWorld.x * 1.7 + uWave) + .15 * sin(vWorld.x * 4.1 - uWave * 2.);
  float foam = exp(-crest * crest * 5.) + .5 * exp(-pow(crest + 1.1, 2.) * 9.) + .3 * exp(-pow(crest + 2.6, 2.) * 6.) + .28 * smoothstep(.2, -.4, crest) * exp(min(crest, 0.) * .35);
  float wave = mix(foam * exp(-uWave * .12), sin(3.1416 * min(uWave / 6., 1.)) * .35, uCalm);
  gl_FragColor = vec4((col + vec3(.55, .74, .95) * wave) * uShow, max(mix(.8, .34, graze) + joint * .12, min(1., wave)));
}
`;

const dustVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uH, uL, uBack, uW, uPixel, uDense, uShow;
varying float vLight;
void main() {
  vec3 p = vec3((aSeed.x - .5) * uW * .92 + sin(uTime * .11 + aSeed.w * 40.) * .2,
                fract(aSeed.y - uTime * mix(.003, .009, aSeed.w)) * uH,
                mix(uBack, -uL, aSeed.z) + sin(uTime * .07 + aSeed.x * 30.) * .3);
  vec4 mv = viewMatrix * vec4(p, 1.);
  float far = -mv.z;
  // 천장의 긴 빛 아래를 지날 때만 반짝인다
  vLight = (.08 + .92 * exp(-p.x * p.x * 2.2)) * (.5 + .5 * sin(uTime * mix(.4, 1.3, aSeed.x) + aSeed.y * 50.)) * exp(-far * far * uDense * uDense) * uShow;
  gl_PointSize = clamp(uPixel * mix(.006, .016, aSeed.w) / max(far, .3), 1., 7.);
  gl_Position = projectionMatrix * mv;
}
`;

const dustFragment = /* glsl */ `
uniform vec3 uGlow;
varying float vLight;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(uGlow * vLight * .5 * exp(-d * d * 3.5) * smoothstep(1., .6, d), 1.);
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
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, small: boolean, private readonly show: Show, calm: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    const sides = show.pieces.length - 1;
    this.shared = {
      uWall: { value: new Vector3(...show.wall) }, uGlow: { value: new Vector3(...show.glow) }, uFog: { value: new Vector3(...show.fog) },
      uDense: { value: DENSE }, uGap: { value: GAP }, uRows: { value: Math.ceil(sides / 2) }, uH: { value: HALL_H }, uHangEnd: { value: HANG_END },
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
    const mat = paint(new Color().setRGB(0.8, 0.78, 0.72, SRGBColorSpace));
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
      if (pad) {
        const m = new Mesh(new PlaneGeometry(w + pad * 2, h + pad * 2), mat.material);
        m.position.z = 0.027;
        g.add(m);
      }
      const picture = new Mesh(new PlaneGeometry(w, h), one.material);
      picture.position.z = 0.03;
      g.add(picture);
      // 벽에서 조금 띄워 건다
      if (at.side) g.position.set(at.x - at.side * 0.04, HANG, at.z);
      else g.position.set(0, HANG_END, at.z + 0.04);
      g.rotation.y = -at.side * Math.PI / 2;
      all.add(g);
    });
    const mirrored = all.clone();
    mirrored.scale.y = -1;
    this.scene.add(all, mirrored);
  }

  /** 이 방에는 물이 없다 */
  touch() {}

  /** i번 그림의 조명을 따뜻하게 한다 — 나갈 때까지 남는다 */
  light(i: number) {
    this.warm[i].on = true;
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
    for (const w of this.warm) if (w.on) w.rows[w.row] = Math.min(1, w.rows[w.row] + dt / 1.6);
    u.uWave.value = Math.min(GONE, (u.uWave.value as number) + dt);
    if (!show) return;
    u.uTime.value = time;
    this.renderer.render(this.scene, this.camera);
  }
}
