import {
  BufferAttribute, ClampToEdgeWrapping, DoubleSide, FrontSide, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh,
  NormalBlending, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, TextureLoader, Vector3, Vector4, WebGLRenderer, type Texture,
} from 'three';
import { NOISE, worldVertex } from '../spring/shaders';
import { HALF, PRINT_H, PRINT_Y, ROOM_H, WORKS, printSpot, wallYaw } from './walk';

/** 그림 파일 — public/exhibitions/edo/<순서>.jpg */
const FILE = (i: number) => `/exhibitions/edo/${i}.jpg`;
/** 그림을 받기 전에 쓰는 가로세로 비(이 연작의 판형) */
const SHAPE = 0.68;

/** 벽 — 먹빛 회벽. 제 계절이 오면 그림 둘레가 조금 밝아진다 */
const wallFragment = /* glsl */ `
precision highp float;
uniform float uShow, uLit;
uniform vec3 uTint;
varying vec3 vWorld;
${NOISE}
void main() {
  float grain = fbm(vec3(vWorld.x * 1.6, vWorld.y * 3.2, vWorld.z * 1.6));
  vec3 base = vec3(0.036, 0.038, 0.046) * (0.82 + 0.36 * grain);
  // 위는 어둡고 그림 높이에서 가장 밝다
  float band = smoothstep(${ROOM_H.toFixed(1)}, 2.6, vWorld.y) * smoothstep(-0.4, 1.2, vWorld.y);
  vec3 col = base * (0.5 + 0.5 * band) + uTint * 0.05 * uLit * band;
  gl_FragColor = vec4(col * uShow, 1.0);
}`;

/** 천장 — 어두운 나무 살 */
const ceilFragment = /* glsl */ `
precision highp float;
uniform float uShow;
varying vec3 vWorld;
void main() {
  float beam = smoothstep(0.42, 0.5, abs(fract(vWorld.x / 1.5) - 0.5));
  vec3 col = mix(vec3(0.012, 0.012, 0.014), vec3(0.03, 0.026, 0.022), beam);
  gl_FragColor = vec4(col * uShow, 1.0);
}`;

/** 바닥 — 검은 옻칠. 아래에 뒤집어 그린 그림이 비쳐 보이고, 걸음이 닿은 자리에 둥근 빛이 번진다 */
const floorFragment = /* glsl */ `
precision highp float;
uniform float uShow, uTime;
uniform vec3 uTint;
uniform vec4 uTouch;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 toEye = cameraPosition - vWorld;
  float graze = 1.0 - clamp(normalize(toEye).y, 0.0, 1.0);
  // 비스듬히 볼수록 잘 비친다
  float mirror = 0.2 + 0.62 * pow(graze, 2.2);
  float grain = fbm(vec3(vWorld.x * 0.7, 0.0, vWorld.z * 9.0));
  vec3 col = vec3(0.012, 0.012, 0.015) * (0.8 + 0.5 * grain);
  float d = length(vWorld.xz - uTouch.xy);
  float ring = exp(-pow((d - uTouch.z * 1.5) / 0.14, 2.0)) * uTouch.w * exp(-uTouch.z * 1.3);
  col += uTint * ring * 0.2;
  gl_FragColor = vec4(col * uShow, 1.0 - mirror);
}`;

const printVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** 그림 — 색을 바꾸지 않는다. 제 계절이 아닐 때는 불을 낮춘 것처럼 어둡게만 한다 */
const printFragment = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform float uShow, uLit, uGain;
varying vec2 vUv;
void main() {
  vec3 col = texture2D(uMap, vUv).rgb;
  gl_FragColor = vec4(col * (0.2 + 0.8 * uLit) * uGain * uShow, 1.0);
}`;

/** 그림 뒤의 대지(종이 테두리) */
const mountFragment = /* glsl */ `
precision highp float;
uniform float uShow, uLit, uGain;
void main() {
  gl_FragColor = vec4(vec3(0.085, 0.08, 0.072) * (0.3 + 0.7 * uLit) * uGain * uShow, 1.0);
}`;

/**
 * 방 안에 내리는 것 — 봄 꽃잎, 여름 비, 가을 단풍, 겨울 눈. 모두 새로 그린 것이고 그림에는 손대지 않는다.
 * aSeed = (x, z, 높이, 제각각), aKind = 계절 번호
 */
const fallVertex = /* glsl */ `
attribute vec4 aSeed;
attribute float aKind;
uniform float uTime, uFlip, uPixel;
uniform vec4 uLit;
varying vec2 vUv;
varying float vKind, vSeed, vFade;
const float HALF = ${HALF.toFixed(1)};
const float TOP = ${ROOM_H.toFixed(1)};
void main() {
  vKind = aKind;
  vSeed = aSeed.w;
  float lit = aKind < 0.5 ? uLit.x : aKind < 1.5 ? uLit.y : aKind < 2.5 ? uLit.z : uLit.w;
  // 꽃잎 · 비 · 단풍 · 눈이 떨어지는 빠르기(m/s)
  float speed = aKind < 0.5 ? 0.42 : aKind < 1.5 ? 6.4 : aKind < 2.5 ? 0.62 : 0.3;
  speed *= 0.75 + 0.5 * aSeed.w;
  float y = mod(aSeed.z * TOP - uTime * speed, TOP);
  float sway = aKind > 0.5 && aKind < 1.5 ? 0.0 : 0.34 + 0.3 * aSeed.w;
  vec3 at = vec3(
    (aSeed.x * 2.0 - 1.0) * (HALF - 0.15) + sin(uTime * (0.5 + aSeed.w) + aSeed.z * 40.0) * sway,
    y,
    (aSeed.y * 2.0 - 1.0) * (HALF - 0.15) + cos(uTime * (0.4 + aSeed.w * 0.7) + aSeed.x * 31.0) * sway);
  at.xz = clamp(at.xz, -HALF + 0.08, HALF - 0.08);
  // 바닥과 천장 가까이에서는 흐려진다
  vFade = lit * smoothstep(0.0, 0.5, y) * smoothstep(TOP, TOP - 1.2, y);
  at.y *= uFlip;

  vec2 size = aKind < 0.5 ? vec2(0.05) : aKind < 1.5 ? vec2(0.006, 0.36) : aKind < 2.5 ? vec2(0.085) : vec2(0.03);
  size *= 0.7 + 0.6 * fract(aSeed.w * 7.3);
  // 꽃잎과 단풍은 돌면서 떨어진다
  float spin = (aKind < 0.5 || (aKind > 1.5 && aKind < 2.5)) ? uTime * (0.6 + 1.6 * aSeed.w) + aSeed.x * 20.0 : 0.0;
  float c = cos(spin), s = sin(spin);
  vec2 corner = position.xy;
  vUv = corner * 2.0;
  // 뒤집히는 것처럼 폭이 줄었다 늘었다 한다
  float flip = (aKind < 0.5 || (aKind > 1.5 && aKind < 2.5)) ? 0.35 + 0.65 * abs(cos(uTime * (0.9 + aSeed.w) + aSeed.y * 17.0)) : 1.0;
  corner = vec2(corner.x * flip * c - corner.y * s, corner.x * flip * s + corner.y * c) * size * 2.0;
  vec4 mv = viewMatrix * vec4(at, 1.0);
  // 눈앞까지 온 것은 흐려진다 — 큰 얼룩으로 그림을 가리지 않게
  vFade *= smoothstep(0.3, 1.3, -mv.z);
  // 멀리서도 한 점보다 작아지지 않게
  float least = (-mv.z) * 1.1 / uPixel;
  if (aKind > 0.5 && aKind < 1.5) {
    mv.x += corner.x + sign(corner.x) * max(0.0, least - size.x);
    mv.y += corner.y * uFlip;
  } else {
    mv.xy += corner * max(1.0, least / (size.x * 0.9));
  }
  gl_Position = projectionMatrix * mv;
}`;

const fallFragment = /* glsl */ `
precision highp float;
uniform float uShow;
varying vec2 vUv;
varying float vKind, vSeed, vFade;
void main() {
  float r = length(vUv);
  float a = atan(vUv.y, vUv.x);
  float shape;
  vec3 col;
  if (vKind < 0.5) {
    // 꽃잎 — 끝이 살짝 패인 둥근 잎
    float edge = 0.78 + 0.16 * cos(a) - 0.12 * pow(max(0.0, cos(a)), 14.0);
    shape = smoothstep(edge, edge - 0.2, length(vUv * vec2(1.0, 1.55)));
    col = mix(vec3(1.0, 0.8, 0.86), vec3(1.0, 0.93, 0.94), vSeed);
  } else if (vKind < 1.5) {
    // 비 — 가는 줄
    shape = smoothstep(1.0, 0.2, abs(vUv.x)) * smoothstep(1.0, 0.5, abs(vUv.y)) * 0.55;
    col = vec3(0.72, 0.82, 0.95);
  } else if (vKind < 2.5) {
    // 단풍 — 다섯 갈래 잎
    float edge = 0.3 + 0.64 * pow(abs(cos(a * 2.5)), 2.1);
    shape = smoothstep(edge, edge - 0.14, r);
    col = mix(vec3(0.92, 0.36, 0.1), vec3(0.78, 0.12, 0.08), vSeed);
    col = mix(col, vec3(0.95, 0.66, 0.16), step(0.72, fract(vSeed * 5.7)));
  } else {
    // 눈 — 부드러운 점
    shape = smoothstep(1.0, 0.1, r);
    col = vec3(0.96, 0.97, 1.0);
  }
  float alpha = shape * vFade * uShow;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
}`;

/** 계절마다 방에 도는 빛의 색 — 봄 · 여름 · 가을 · 겨울 */
const TINTS: [number, number, number][] = [[1.0, 0.8, 0.86], [0.62, 0.8, 1.0], [1.0, 0.62, 0.3], [0.86, 0.92, 1.0]];

export class Parlor {
  readonly camera = new PerspectiveCamera(66, 1, 0.05, 80);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly maps: Texture[] = [];
  private readonly shared = {
    uTime: { value: 0 }, uShow: { value: 0 }, uPixel: { value: 600 }, uTint: { value: new Vector3(1, 1, 1) },
    uLit: { value: new Vector4(1, 0, 0, 0) }, uTouch: { value: new Vector4(0, 0, 9, 0) },
  };
  /** 벽마다 닿는 빛 — 그림과 벽이 함께 쓴다 */
  private readonly wallLit = [0, 1, 2, 3].map(() => ({ value: 0 }));
  private loaded = 0;
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, small: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x020203, 1);
    this.build(small ? 170 : 380);
  }

  private build(each: number) {
    const u = this.shared;
    // 벽 넷과 천장
    for (let w = 0; w < 4; w += 1) {
      const yaw = wallYaw(w);
      const wall = new Mesh(new PlaneGeometry(HALF * 2, ROOM_H), new ShaderMaterial({
        vertexShader: worldVertex, fragmentShader: wallFragment, side: FrontSide,
        uniforms: { uShow: u.uShow, uTint: u.uTint, uLit: this.wallLit[w] },
      }));
      wall.position.set(-Math.sin(yaw) * HALF, ROOM_H / 2, -Math.cos(yaw) * HALF);
      wall.rotation.y = yaw;
      this.scene.add(wall);
    }
    const ceil = new Mesh(new PlaneGeometry(HALF * 2, HALF * 2), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: ceilFragment, uniforms: { uShow: u.uShow },
    }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = ROOM_H;
    this.scene.add(ceil);

    // 그림 열두 점 — 벽에 한 장, 바닥 아래에 뒤집어 한 장(바닥에 비친 모습)
    const sharp = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const loader = new TextureLoader();
    WORKS.forEach((_, i) => {
      const spot = printSpot(i);
      const lit = this.wallLit[spot.wall];
      const frames: Mesh[] = [];
      const map = loader.load(FILE(i), (t) => {
        this.loaded += 1;
        // 받은 그림의 비율대로 폭을 맞춘다 — 그림을 늘리거나 자르지 않는다
        const img = t.image as { width: number; height: number };
        frames.forEach((f) => { f.scale.x = (img.width / img.height) / SHAPE; });
      });
      map.colorSpace = SRGBColorSpace;
      map.wrapS = ClampToEdgeWrapping;
      map.wrapT = ClampToEdgeWrapping;
      map.minFilter = LinearMipmapLinearFilter;
      map.anisotropy = sharp;
      this.maps.push(map);
      for (const flip of [1, -1]) {
        const gain = { value: flip > 0 ? 1 : 0.5 };
        const print = new Mesh(new PlaneGeometry(PRINT_H * SHAPE, PRINT_H), new ShaderMaterial({
          vertexShader: printVertex, fragmentShader: printFragment, side: DoubleSide,
          uniforms: { uMap: { value: map }, uShow: u.uShow, uLit: lit, uGain: gain },
        }));
        const mount = new Mesh(new PlaneGeometry(PRINT_H * SHAPE + 0.16, PRINT_H + 0.16), new ShaderMaterial({
          vertexShader: printVertex, fragmentShader: mountFragment, side: DoubleSide,
          uniforms: { uShow: u.uShow, uLit: lit, uGain: gain },
        }));
        const inward = 0.03;
        const fx = -Math.sin(spot.yaw);
        const fz = -Math.cos(spot.yaw);
        const y = (PRINT_Y + PRINT_H / 2) * flip;
        print.position.set(spot.x - fx * inward, y, spot.z - fz * inward);
        mount.position.set(spot.x - fx * inward * 0.5, y, spot.z - fz * inward * 0.5);
        for (const m of [print, mount]) {
          m.rotation.y = spot.yaw;
          m.scale.y = flip;
          this.scene.add(m);
          frames.push(m);
        }
      }
    });

    // 바닥 — 반쯤 비치는 옻칠. 아래의 뒤집힌 그림이 비쳐 보인다
    const floor = new Mesh(new PlaneGeometry(HALF * 2, HALF * 2), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: floorFragment, transparent: true, depthWrite: false,
      uniforms: { uShow: u.uShow, uTime: u.uTime, uTint: u.uTint, uTouch: u.uTouch },
    }));
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = 1;
    this.scene.add(floor);

    // 내리는 것 — 계절마다 each개
    const count = each * 4;
    const seeds = new Float32Array(count * 4);
    const kinds = new Float32Array(count);
    let state = 20261224;
    const rand = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < count; i += 1) {
      seeds.set([rand(), rand(), rand(), rand()], i * 4);
      kinds[i] = i % 4;
    }
    const card = new PlaneGeometry(1, 1);
    const shape = new InstancedBufferGeometry();
    shape.index = card.index;
    shape.setAttribute('position', card.getAttribute('position') as BufferAttribute);
    shape.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
    shape.setAttribute('aKind', new InstancedBufferAttribute(kinds, 1));
    shape.instanceCount = count;
    for (const flip of [-1, 1]) {
      const fall = new Mesh(shape, new ShaderMaterial({
        vertexShader: fallVertex, fragmentShader: fallFragment, transparent: true, depthWrite: false, blending: NormalBlending, side: DoubleSide,
        uniforms: { uTime: u.uTime, uShow: u.uShow, uPixel: u.uPixel, uLit: u.uLit, uFlip: { value: flip } },
      }));
      fall.frustumCulled = false;
      // 비친 것은 바닥보다 먼저, 방 안의 것은 바닥 다음에
      fall.renderOrder = flip < 0 ? 0 : 2;
      this.scene.add(fall);
    }
  }

  /** 걸음이 닿은 자리 — 바닥에 둥근 빛이 번진다 */
  touch(x: number, z: number, _size = 0.26, strength = 0.085) {
    this.shared.uTouch.value.set(x, z, 0, Math.min(1.4, strength * 12));
  }

  /** 벽마다 닿는 빛(0~1) — 계절 시간표가 정한다 */
  set light(lit: [number, number, number, number]) {
    this.shared.uLit.value.set(...lit);
    const tint = this.shared.uTint.value.set(0, 0, 0);
    lit.forEach((amount, w) => {
      this.wallLit[w].value = amount;
      tint.x += TINTS[w][0] * amount;
      tint.y += TINTS[w][1] * amount;
      tint.z += TINTS[w][2] * amount;
    });
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // 세로 화면에서도 그림 한 점이 가로로 다 들어오게
    this.camera.fov = width < height ? 84 : 66;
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

  /** 그림을 다 받았는지 */
  get ready() {
    return this.loaded === WORKS.length;
  }

  close() {
    this.scene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as ShaderMaterial).dispose();
      }
    });
    this.maps.forEach((t) => t.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // 여러 번 드나들어도 브라우저의 그래픽 자리를 차지하지 않게
  }

  draw(time: number, dt: number, show = true) {
    this.shared.uTouch.value.z += dt;
    // 그림을 다 받으면 천천히 밝아진다
    if (this.ready) this.shared.uShow.value = Math.min(1, this.shared.uShow.value + dt / 1.4);
    if (!show) return;
    this.shared.uTime.value = time;
    this.renderer.render(this.scene, this.camera);
  }
}
