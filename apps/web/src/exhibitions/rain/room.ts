import {
  AdditiveBlending, BackSide, CircleGeometry, Color, DodecahedronGeometry, FogExp2, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';
import { NOISE, worldVertex } from '../spring/shaders';

/** 멀리 갈수록 비에 잠기는 정도 */
const DENSE = 0.042;
/** 빗줄기가 내리는 넓이(반지름) */
const SPREAD = 30;
const HORIZON: [number, number, number] = [0.05, 0.075, 0.1];

/** 빗줄기 하나의 빠르기·길이·지금 높이 — 빗줄기와 바닥의 물결이 같은 셈을 쓴다 */
const FALL = /* glsl */ `
attribute vec2 aPlace;
attribute vec4 aSeed;
uniform float uTime, uFall, uStill, uRain, uDense, uShow;
uniform vec3 uTouch;
const float TOP = 12.;
float fallSpeed() { return mix(2.6, 5.4, aSeed.x); }
float fallLength() { return mix(1., 3.4, aSeed.y); }
float fallPhase() { return fract(uFall * fallSpeed() / (TOP + fallLength()) + aSeed.z); }
/** 비가 가늘 때는 일부만 내린다 */
float fallShown() { return smoothstep(uRain, uRain - .08, fract(aSeed.x * 7.31 + aSeed.z * 3.77)); }
/** 바람결 — 밝은 띠가 들을 천천히 지나간다 */
float gust() { float g = .5 + .5 * sin(aPlace.x * .21 + aPlace.y * .13 - uTime * .7); return .3 + .7 * g * g; }
/** 바닥을 누른 자리 둘레의 비가 잠깐 밝아진다 */
float wake() { vec2 d = aPlace - uTouch.xy; return 2.5 * exp(-dot(d, d) / 7.) * exp(-uTouch.z * .7); }
`;

const strandVertex = /* glsl */ `
${FALL}
uniform float uFlip, uThin;
varying float vAlong, vAcross, vLight;
void main() {
  float len = fallLength();
  float head = TOP - fallPhase() * (TOP + len);
  vAlong = position.y + .5;
  vAcross = position.x * 2.;
  // 붙잡힌 비는 꼬리를 거두고 짧은 빛 방울로 떠 있다
  float seen = len * mix(1., .12, uStill);
  vec3 at = vec3(aPlace.x, max(0., head + seen * vAlong), aPlace.y);
  vec2 toEye = cameraPosition.xz - aPlace;
  float far = length(toEye);
  float want = mix(.008, .022, aSeed.w) * (1. + .6 * uStill);
  float wide = max(want, far * uThin); // 멀어도 한 점보다 가늘어지지 않게, 대신 그만큼 흐리게
  at.xz += normalize(vec2(toEye.y, -toEye.x)) * position.x * wide;
  at.y *= uFlip;
  vLight = fallShown() * (want / wide) * (gust() + wake()) * (1. + 3.4 * uStill) * smoothstep(.3, 1.3, far) * exp(-far * far * uDense * uDense) * uShow;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const strandFragment = /* glsl */ `
uniform vec3 uGlow;
uniform float uGain;
varying float vAlong, vAcross, vLight;
void main() {
  // 떨어지는 끝이 가장 밝고, 위로 갈수록 꼬리처럼 흐려진다
  float body = .12 + .88 * pow(1. - vAlong, 2.2);
  gl_FragColor = vec4(uGlow * vLight * body * (1. - vAcross * vAcross) * uGain, 1.);
}
`;

const ringVertex = /* glsl */ `
${FALL}
uniform float uHeld, uRing;
varying vec2 vUv;
varying float vAge, vLight;
void main() {
  float len = fallLength();
  float period = (TOP + len) / fallSpeed();
  // 빗줄기 끝이 바닥에 닿은 뒤로 흐른 시간
  vAge = fract(fallPhase() - TOP / (TOP + len) + 1.) * period + uHeld; // 비가 멈춰도 이미 번지던 물결은 마저 번진다
  vUv = position.xy * 2.;
  vec3 at = vec3(aPlace.x + position.x * 1.7, .004, aPlace.y + position.y * 1.7);
  float far = length(at - cameraPosition);
  vLight = fallShown() * (gust() + wake()) * exp(-vAge * 1.6) * exp(-far * far * uDense * uDense) * uShow * uRing;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const ringFragment = /* glsl */ `
uniform vec3 uGlow;
varying vec2 vUv;
varying float vAge, vLight;
void main() {
  float r = length(vUv);
  float ring = smoothstep(.09, 0., abs(r - vAge * .6)) * step(r, 1.);
  gl_FragColor = vec4(uGlow * vLight * ring * .95, 1.);
}
`;

/** 젖은 현무암 바닥 — 낮게 볼수록 먼 하늘빛이 비치고, 가운데로 빗물이 모여 땅속으로 스민다 */
const floorFragment = /* glsl */ `
uniform vec3 uGlow, uHorizon;
uniform vec3 uTouch;
uniform float uTime, uDense, uShow, uRain;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  float graze = pow(1. - eye.y / far, 5.);
  float r = length(vWorld.xz);
  float stone = fbm(vec3(vWorld.xz * 2.2, 0.));
  // 숨골 — 물결이 가운데로 모여든다
  float pool = exp(-r * r / 4.5);
  float gather = .5 + .5 * sin(r * 6.5 + uTime * 1.5 + stone * 2.);
  vec2 d = vWorld.xz - uTouch.xy;
  float tap = smoothstep(.12, 0., abs(length(d) - uTouch.z * 1.4)) * exp(-uTouch.z * 1.1);
  vec3 col = uHorizon * (.1 + .12 * stone) + uGlow * (graze * (.1 + .1 * uRain) + pool * (.07 + .3 * gather * gather) + tap * .5);
  gl_FragColor = vec4(mix(uHorizon, col, exp(-far * far * uDense * uDense)) * uShow, 1.);
}
`;

const skyFragment = /* glsl */ `
uniform vec3 uHorizon;
uniform float uTime, uShow, uRain;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 dir = normalize(vWorld);
  // 들어선 쪽 앞 하늘이 조금 더 밝다 — 방향을 잃지 않게
  float side = .5 + .5 * dot(normalize(dir.xz + 1e-4), vec2(0., -1.));
  float cloud = fbm(vec3(dir.xz / (abs(dir.y) + .25) * 1.4, uTime * .02));
  vec3 low = uHorizon * (.75 + .9 * side * side) * (.8 + .4 * cloud);
  vec3 col = mix(low, uHorizon * .12, smoothstep(0., .5, dir.y));
  gl_FragColor = vec4(mix(uHorizon, col, smoothstep(-.02, .06, dir.y)) * uShow * (1.1 - .25 * uRain), 1.);
}
`;

/** 비 오는 들 — 빗줄기가 빛의 실처럼 내리고, 젖은 바닥에 비치고, 닿은 자리마다 물결이 번진다 */
export class Field {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 220);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly shared: Record<string, { value: unknown }>;
  private readonly touched = new Vector3(0, 0, 99);
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, small: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    this.shared = {
      uTime: { value: 0 }, uFall: { value: 0 }, uStill: { value: 0 }, uHeld: { value: 0 }, uRing: { value: 1 }, uRain: { value: 0.6 }, uDense: { value: DENSE }, uShow: { value: 0 }, uThin: { value: 0.001 }, uTouch: { value: this.touched },
      uGlow: { value: new Vector3(0.72, 0.86, 1) }, uHorizon: { value: new Vector3(...HORIZON) },
    };
    const fog = new Color().setRGB(...HORIZON, SRGBColorSpace);
    this.scene.background = fog;
    this.scene.fog = new FogExp2(fog, DENSE);
    this.build(small ? 1800 : 4200);
  }

  private build(count: number) {
    const sky = new Mesh(new SphereGeometry(150, 32, 16), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: skyFragment, uniforms: this.shared, side: BackSide, depthWrite: false, fog: false,
    }));
    sky.renderOrder = -3;
    const floor = new Mesh(new CircleGeometry(150, 64), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: floorFragment, uniforms: this.shared, depthWrite: false,
    }));
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = -2;

    // 빗줄기마다 자리와 씨앗값 — 빗줄기, 바닥에 비친 빗줄기, 물결이 같이 쓴다
    const place = new Float32Array(count * 2);
    const seed = new Float32Array(count * 4).map(() => Math.random());
    for (let i = 0; i < count; i += 1) {
      const r = SPREAD * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      place[i * 2] = Math.cos(a) * r;
      place[i * 2 + 1] = Math.sin(a) * r;
    }
    const card = new PlaneGeometry(1, 1);
    const shape = new InstancedBufferGeometry();
    shape.index = card.index;
    shape.setAttribute('position', card.getAttribute('position'));
    shape.setAttribute('aPlace', new InstancedBufferAttribute(place, 2));
    shape.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
    shape.instanceCount = count;
    const lines = (flip: number, gain: number) => {
      const m = new Mesh(shape, new ShaderMaterial({
        vertexShader: strandVertex, fragmentShader: strandFragment, transparent: true, blending: AdditiveBlending, depthWrite: false,
        uniforms: { ...this.shared, uFlip: { value: flip }, uGain: { value: gain } },
      }));
      m.frustumCulled = false;
      return m;
    };
    const rings = new Mesh(shape, new ShaderMaterial({
      vertexShader: ringVertex, fragmentShader: ringFragment, uniforms: this.shared, transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    rings.frustumCulled = false;
    this.scene.add(sky, floor, this.wall(), lines(-1, 0.5), rings, lines(1, 1));
  }

  /** 들을 두른 돌담 — 걸을 수 있는 자리 바깥에, 군데군데 끊겨 있다 */
  private wall() {
    const stones: Matrix4[] = [];
    const turn = new Quaternion();
    const axis = new Vector3();
    for (let i = 0; i < 150; i += 1) {
      const a = (i / 150) * Math.PI * 2;
      if (Math.sin(a * 3 + 0.6) > 0.72) continue; // 끊긴 자리
      const r = 15.6 + Math.sin(a * 5) * 0.8;
      for (let k = 0; k < 3; k += 1) {
        if (k === 2 && Math.random() < 0.45) continue;
        const size = 0.3 + Math.random() * 0.16;
        turn.setFromAxisAngle(axis.set(Math.random(), Math.random(), Math.random()).normalize(), Math.random() * 6.28);
        stones.push(new Matrix4().compose(
          new Vector3(Math.cos(a) * (r + (Math.random() - 0.5) * 0.3), 0.24 + k * 0.42, Math.sin(a) * (r + (Math.random() - 0.5) * 0.3)),
          turn, new Vector3(size * 1.25, size, size * 1.1),
        ));
      }
    }
    const mesh = new InstancedMesh(new DodecahedronGeometry(1, 0), new MeshBasicMaterial({ color: 0x020304 }), stones.length);
    stones.forEach((m, i) => mesh.setMatrixAt(i, m));
    return mesh;
  }

  /** 바닥을 누른 자리에서 물결이 번지고 둘레의 비가 밝아진다 */
  touch(x: number, z: number) {
    this.touched.set(x, z, 0);
  }

  set rain(amount: number) {
    this.shared.uRain.value = amount;
  }

  /** 비의 시계와 빠르기. held = 비를 붙잡고 있는 시간(초), 아니면 0 */
  fall(clock: number, rate: number, held: number) {
    const u = this.shared;
    u.uFall.value = clock;
    u.uStill.value = Math.max(0, 1 - rate);
    if (held < (u.uHeld.value as number)) u.uRing.value = 0; // 놓는 순간, 다 번진 물결이 되살아나 보이지 않게
    u.uHeld.value = held;
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 84 : 70;
    this.camera.updateProjectionMatrix();
    this.lens((height * ratio * this.scale) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
  }

  /** 화면 한 점이 1m 앞에서 차지하는 폭의 0.7배 */
  lens(px: number) {
    this.shared.uThin.value = 0.7 / px;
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
      if (o instanceof Mesh) {
        seen.add(o.geometry);
        seen.add(o.material as ShaderMaterial);
      }
    });
    seen.forEach((s) => s.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // 여러 번 드나들어도 브라우저의 그래픽 자리를 차지하지 않게
  }

  draw(time: number, dt: number, show = true) {
    const u = this.shared;
    u.uShow.value = Math.min(1, (u.uShow.value as number) + dt / 1.5);
    this.touched.z += dt;
    u.uRing.value = Math.min(1, (u.uRing.value as number) + dt / 0.4);
    if (!show) return;
    u.uTime.value = time;
    this.renderer.render(this.scene, this.camera);
  }
}
