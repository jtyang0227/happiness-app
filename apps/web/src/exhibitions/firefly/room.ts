import {
  AdditiveBlending, BackSide, CircleGeometry, Color, CylinderGeometry, DoubleSide, FogExp2, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, Vector3, Vector4, WebGLRenderer, type BufferGeometry,
} from 'three';
import { NOISE, worldVertex } from '../spring/shaders';
import { GROVE_R, STALKS, type Swarm } from './walk';

/** 멀리 갈수록 밤안개에 잠기는 정도 */
const DENSE = 0.05;
const HORIZON: [number, number, number] = [0.02, 0.05, 0.056];

/** 한꺼번에 깜빡이는 박자 — 반딧불과 대나무에 닿는 빛이 같은 셈을 쓴다 */
const BLINK = /* glsl */ `
uniform float uTime, uSync, uDense, uShow, uTogether;
uniform vec4 uTouch;
uniform vec3 uSwarm;
const float BEAT = 2.6;
/** 빠르게 켜지고 천천히 꺼진다 */
float pulse(float p) { return smoothstep(0., .1, p) * exp(-p * 4.2); }
/** 숲 가운데에서 바깥으로 번지는 빛의 물결. 박자가 다 모이면 숲 전체가 한 번에 켜진다 */
float chorus(vec2 place) {
  float spread = 1. - smoothstep(.72, 1., uSync);
  return pulse(fract(uTime / BEAT - length(place) * .055 * spread));
}
/** 발을 디디거나 누른 자리 — 둘레의 반딧불이 깨어난다 */
float wake(vec2 place) {
  vec2 d = place - uTouch.xy;
  return uTouch.w * exp(-dot(d, d) / 5.) * exp(-uTouch.z * .55);
}
/** 가만히 선 사람 둘레에 모인 반딧불의 박자 */
float hearth() { return mix(.3, pulse(fract(uTime / BEAT)) * 1.3, uTogether); }
/** 모인 빛이 둘레의 줄기와 물에 닿는 정도 */
float company(vec2 place) {
  vec2 d = place - uSwarm.xy;
  return uSwarm.z * uSwarm.z * hearth() * exp(-dot(d, d) / 7.);
}
`;

const flyVertex = /* glsl */ `
attribute vec3 aHome;
attribute vec4 aSeed;
${BLINK}
uniform float uFlip, uThin, uReach;
varying vec2 vUv;
varying float vLight;
void main() {
  float t = uTime;
  vec3 at = aHome + vec3(
    sin(t * (.21 + .2 * aSeed.x) + aSeed.y * 6.28) * .7 + sin(t * .9 + aSeed.z * 6.28) * .08,
    sin(t * (.3 + .2 * aSeed.z) + aSeed.x * 6.28) * .28,
    cos(t * (.19 + .2 * aSeed.y) + aSeed.w * 6.28) * .7);
  float woke = wake(aHome.xz);
  at.y += woke * .55;
  // 가까이 사는 것부터 하나씩 다가와 사람 둘레를 천천히 돈다
  float close = 1. - smoothstep(uReach - 2.5, uReach, length(aHome.xz - uSwarm.xy));
  float come = close * smoothstep(aSeed.w * .6, aSeed.w * .6 + .4, uSwarm.z);
  float turn = aSeed.y * 6.28 + t * mix(.16, .34, aSeed.x) * (aSeed.z < .5 ? -1. : 1.);
  float ring = 1.1 + 2. * aSeed.x + .18 * sin(t * .6 + aSeed.w * 30.);
  at = mix(at, vec3(uSwarm.x + cos(turn) * ring, .5 + 1.9 * aSeed.z + .16 * sin(t * .8 + aSeed.y * 20.), uSwarm.y + sin(turn) * ring), come);
  // 저마다의 박자로 깜빡이다가, 하나씩 숲의 박자에 들어온다
  float own = pulse(fract(t / mix(1.9, 3.7, aSeed.x) + aSeed.y));
  float joined = smoothstep(aSeed.w - .06, aSeed.w + .06, uSync * 1.12);
  float glow = mix(own * .8, chorus(aHome.xz), joined) + .035 + woke;
  glow = mix(glow, mix(own + .25, pulse(fract(t / BEAT)) * 1.4 + .06, uTogether), come);
  at.y = max(.03, at.y) * uFlip;
  vec4 eye = viewMatrix * vec4(at, 1.);
  float far = length(eye.xyz);
  float want = .075 + .05 * aSeed.z;
  float wide = max(want, far * uThin * 3.); // 멀어도 점 세 개보다 작아지지 않게, 대신 그만큼 흐리게
  vUv = position.xy * 2.;
  eye.xy += position.xy * wide * 2.;
  vLight = glow * (want * want) / (wide * wide) * smoothstep(.25, .9, far) * exp(-far * far * uDense * uDense * .55) * uShow;
  gl_Position = projectionMatrix * eye;
}
`;

const flyFragment = /* glsl */ `
uniform vec3 uGlow;
uniform float uGain;
varying vec2 vUv;
varying float vLight;
void main() {
  float r2 = dot(vUv, vUv);
  // 가운데 밝은 점과 둘레에 번지는 빛
  float body = exp(-r2 * 26.) * 1.9 + exp(-r2 * 4.5) * .42;
  gl_FragColor = vec4(uGlow * vLight * body * (1. - smoothstep(.7, 1., r2)) * uGain, 1.);
}
`;

const stalkVertex = /* glsl */ `
attribute vec2 aBase;
attribute vec4 aShape;
uniform float uFlip;
varying vec3 vWorld, vNormal;
varying float vUp;
void main() {
  float y = position.y * aShape.x;
  float thick = aShape.y * (1. - .45 * position.y);
  // 위로 갈수록 조금씩 휜다
  vec2 bend = vec2(cos(aShape.z), sin(aShape.z)) * aShape.w * y * y / aShape.x * 4.;
  vec3 at = vec3(aBase.x + position.x * thick + bend.x, y * uFlip, aBase.y + position.z * thick + bend.y);
  vWorld = at;
  vUp = y;
  vNormal = normalize(vec3(position.x, 0., position.z));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const stalkFragment = /* glsl */ `
${BLINK}
uniform vec3 uGlow, uHorizon, uMoon;
uniform float uFlip, uJoin;
varying vec3 vWorld, vNormal;
varying float vUp;
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  // 마디 — 일정한 간격으로 가는 테
  float knot = smoothstep(.022, 0., abs(fract(vUp / .46 + .13) - .5) - .47);
  vec3 bark = vec3(.03, .07, .04) * (1. - .55 * knot);
  float rim = pow(1. - abs(dot(normalize(eye), vNormal)), 2.);
  float moon = max(0., dot(vNormal, uMoon)) * .55 + rim * .35;
  // 반딧불 빛이 낮은 데서 올라와 줄기를 물들인다
  float low = exp(-vUp / 2.6);
  float fire = (chorus(vWorld.xz) * uJoin + .05 + wake(vWorld.xz) * 1.4 + company(vWorld.xz)) * low;
  vec3 col = bark * (.55 + 2.6 * moon) + vec3(.04, .09, .1) * moon + uGlow * fire * (.16 + .3 * rim);
  col = mix(uHorizon, col, exp(-far * far * uDense * uDense));
  // 물에 비친 줄기는 낮게 볼수록 또렷하다
  float mirror = uFlip < 0. ? .16 + .5 * pow(1. - abs(eye.y) / far, 3.) : 1.;
  gl_FragColor = vec4(col * uShow, mirror);
}
`;

const leafVertex = /* glsl */ `
attribute vec3 aAt;
attribute vec4 aTurn;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
varying float vSeed;
void main() {
  vUv = position.xy;
  vSeed = aTurn.w;
  float c = cos(aTurn.x), s = sin(aTurn.x);
  // 가지는 비스듬히 누워 있고, 끝이 아래로 처지며 바람에 조금 흔들린다
  float droop = .32 + sin(uTime * .5 + aTurn.w * 40.) * .05;
  vec3 p = vec3(position.x, position.y * cos(aTurn.y) - position.x * position.x * droop, position.y * sin(aTurn.y)) * aTurn.z;
  vec3 at = aAt + vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  vWorld = at;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const leafFragment = /* glsl */ `
uniform vec3 uHorizon, uMoon;
uniform float uDense, uShow;
varying vec2 vUv;
varying vec3 vWorld;
varying float vSeed;
void main() {
  // 가지 하나에서 부채꼴로 뻗은 댓잎 다섯 장
  float leaf = 0.;
  for (int k = 0; k < 5; k++) {
    float a = (float(k) - 2.) * .26 + (vSeed - .5) * .2;
    vec2 q = vec2(vUv.x * cos(a) + vUv.y * sin(a), -vUv.x * sin(a) + vUv.y * cos(a));
    float along = q.x / (.8 + .18 * fract(vSeed * 7. + float(k) * .37));
    leaf = max(leaf, step(abs(q.y), .05 * sin(clamp(along, 0., 1.) * 3.1416)) * step(0., along) * step(along, 1.));
  }
  if (leaf < .5) discard;
  float far = length(cameraPosition - vWorld);
  vec3 col = vec3(.012, .03, .018) + vec3(.02, .05, .05) * max(0., uMoon.y) * (.5 + .5 * vSeed);
  gl_FragColor = vec4(mix(uHorizon, col, exp(-far * far * uDense * uDense)) * uShow, 1.);
}
`;

/** 얕은 물이 고인 숲 바닥 — 낮게 볼수록 밤하늘이 비치고, 디딘 자리에서 물결이 번진다 */
const floorFragment = /* glsl */ `
${BLINK}
uniform vec3 uGlow, uHorizon, uMoon;
uniform float uJoin;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  float graze = pow(1. - eye.y / far, 5.);
  float moss = fbm(vec3(vWorld.xz * 1.7, 0.));
  float still = fbm(vec3(vWorld.xz * .5, uTime * .08));
  vec2 d = vWorld.xz - uTouch.xy;
  float ring = smoothstep(.1, 0., abs(length(d) - uTouch.z * 1.1)) * exp(-uTouch.z * 1.2) * min(1., uTouch.w * 2.);
  float fire = chorus(vWorld.xz) * uJoin + .04 + wake(vWorld.xz) + company(vWorld.xz) * 1.6;
  vec3 back = reflect(-eye / far, normalize(vec3((still - .5) * .16, 1., (moss - .5) * .16)));
  float sheen = pow(max(0., dot(back, uMoon)), 9.);
  vec3 col = uHorizon * (.16 + .2 * moss) + vec3(.02, .05, .055) * graze * (.6 + .8 * still) + vec3(.05, .1, .12) * sheen * 1.1
    + uGlow * (fire * (.02 + .06 * graze) + ring * .3);
  gl_FragColor = vec4(mix(uHorizon, col, exp(-far * far * uDense * uDense)) * uShow, 1.);
}
`;

const skyFragment = /* glsl */ `
uniform vec3 uHorizon, uMoon;
uniform float uTime, uShow;
varying vec3 vWorld;
${NOISE}
void main() {
  vec3 dir = normalize(vWorld);
  float haze = fbm(vec3(dir.xz / (abs(dir.y) + .3) * 1.2, uTime * .012));
  // 달은 보이지 않고, 달 있는 쪽 하늘만 밝다 — 방향을 잃지 않게
  float near = max(0., dot(dir, uMoon));
  vec3 col = uHorizon * (.5 + .5 * haze) + vec3(.05, .1, .12) * (pow(near, 6.) * .9 + pow(near, 40.) * 1.2);
  col = mix(col, uHorizon * .3, smoothstep(.3, .95, dir.y) * (1. - pow(near, 6.)));
  gl_FragColor = vec4(mix(uHorizon, col, smoothstep(-.02, .08, dir.y)) * uShow, 1.);
}
`;

/** 씨앗값이 같으면 늘 같은 숲이 된다 */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** 밤의 대숲 — 반딧불이 저마다 깜빡이다 한 박자로 모이고, 걸음마다 발밑에서 깨어난다 */
export class Grove {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 220);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly shared: Record<string, { value: unknown }>;
  private readonly touched = new Vector4(0, 0, 99, 0);
  private readonly swarmed = new Vector3();
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, small: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    this.shared = {
      uTime: { value: 0 }, uSync: { value: 0 }, uJoin: { value: 0 }, uDense: { value: DENSE }, uShow: { value: 0 }, uThin: { value: 0.001 },
      uTouch: { value: this.touched }, uSwarm: { value: this.swarmed }, uTogether: { value: 0 },
      uReach: { value: small ? 13 : 9 }, // 휴대폰은 반딧불이 절반이라 더 멀리서도 온다
      uGlow: { value: new Vector3(0.74, 1, 0.3) }, uHorizon: { value: new Vector3(...HORIZON) },
      uMoon: { value: new Vector3(0.25, 0.5, -0.83).normalize() },
    };
    const fog = new Color().setRGB(...HORIZON, SRGBColorSpace);
    this.scene.background = fog;
    this.scene.fog = new FogExp2(fog, DENSE);
    this.build(small);
  }

  private instanced(base: BufferGeometry, count: number, attrs: Record<string, [Float32Array, number]>) {
    const shape = new InstancedBufferGeometry();
    shape.index = base.index;
    shape.setAttribute('position', base.getAttribute('position'));
    Object.entries(attrs).forEach(([name, [data, size]]) => shape.setAttribute(name, new InstancedBufferAttribute(data, size)));
    shape.instanceCount = count;
    return shape;
  }

  private build(small: boolean) {
    const rand = dice(20261224);
    const sky = new Mesh(new SphereGeometry(150, 32, 16), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: skyFragment, uniforms: this.shared, side: BackSide, depthWrite: false, fog: false,
    }));
    sky.renderOrder = -3;
    const floor = new Mesh(new CircleGeometry(150, 64), new ShaderMaterial({
      vertexShader: worldVertex, fragmentShader: floorFragment, uniforms: this.shared, depthWrite: false,
    }));
    floor.rotation.x = -Math.PI / 2;
    floor.renderOrder = -2;

    // 대나무 줄기 — 걷기 셈과 같은 자리(STALKS)
    const n = STALKS.length;
    const base = new Float32Array(n * 2);
    const form = new Float32Array(n * 4);
    STALKS.forEach((s, i) => {
      base.set([s.x, s.z], i * 2);
      form.set([s.tall, s.thick, s.turn, s.lean], i * 4);
    });
    const pole = new CylinderGeometry(1, 1, 1, small ? 5 : 7, 6, true);
    pole.translate(0, 0.5, 0);
    const poles = this.instanced(pole, n, { aBase: [base, 2], aShape: [form, 4] });
    const stalks = (flip: number) => {
      const m = new Mesh(poles, new ShaderMaterial({
        vertexShader: stalkVertex, fragmentShader: stalkFragment, uniforms: { ...this.shared, uFlip: { value: flip } }, transparent: flip < 0, depthWrite: flip > 0,
      }));
      m.frustumCulled = false;
      m.renderOrder = flip < 0 ? -1 : 0;
      return m;
    };

    // 댓잎 — 줄기 위쪽에 가지마다 한 묶음
    const per = small ? 6 : 11;
    const at = new Float32Array(n * per * 3);
    const turn = new Float32Array(n * per * 4);
    STALKS.forEach((s, i) => {
      for (let k = 0; k < per; k += 1) {
        const j = i * per + k;
        const up = s.tall * (0.42 + 0.58 * rand());
        const a = rand() * Math.PI * 2;
        const lean = s.lean * up * up / s.tall * 4;
        at.set([s.x + Math.cos(s.turn) * lean, up, s.z + Math.sin(s.turn) * lean], j * 3);
        turn.set([a, 0.5 + rand() * 0.9, 0.62 + rand() * 0.6, rand()], j * 4);
      }
    });
    const card = new PlaneGeometry(1, 1);
    card.translate(0.5, 0, 0);
    const leaves = new Mesh(this.instanced(card, n * per, { aAt: [at, 3], aTurn: [turn, 4] }), new ShaderMaterial({
      vertexShader: leafVertex, fragmentShader: leafFragment, uniforms: this.shared, side: DoubleSide,
    }));
    leaves.frustumCulled = false;

    // 반딧불 — 걷는 자리와 그 둘레, 낮은 데에 많다
    const count = small ? 520 : 1100;
    const home = new Float32Array(count * 3);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const r = (GROVE_R + 9) * Math.sqrt(rand());
      const a = rand() * Math.PI * 2;
      home.set([Math.cos(a) * r, 0.25 + 3.4 * rand() ** 1.8, Math.sin(a) * r], i * 3);
      seed.set([rand(), rand(), rand(), rand()], i * 4);
    }
    const dot = this.instanced(new PlaneGeometry(1, 1), count, { aHome: [home, 3], aSeed: [seed, 4] });
    const flies = (flip: number, gain: number) => {
      const m = new Mesh(dot, new ShaderMaterial({
        vertexShader: flyVertex, fragmentShader: flyFragment, transparent: true, blending: AdditiveBlending, depthWrite: false,
        uniforms: { ...this.shared, uFlip: { value: flip }, uGain: { value: gain } },
      }));
      m.frustumCulled = false;
      m.renderOrder = flip < 0 ? -1 : 1;
      return m;
    };
    this.scene.add(sky, floor, stalks(-1), flies(-1, 0.42), stalks(1), leaves, flies(1, 1));
  }

  /** 디디거나 누른 자리 — 물결이 번지고 둘레의 반딧불이 깨어 날아오른다 */
  touch(x: number, z: number, _size = 0.26, strength = 0.085) {
    this.touched.set(x, z, 0, Math.min(1.6, strength * 14));
  }

  /** 0 제각각 ~ 1 한꺼번에 */
  set sync(amount: number) {
    this.shared.uSync.value = amount;
    // 박자에 들어온 반딧불의 몫 — 줄기와 바닥에 닿는 빛의 세기
    this.shared.uJoin.value = Math.min(1, amount * 1.12);
  }

  /** 가만히 선 사람에게 모인 정도 */
  set swarm(s: Swarm) {
    this.swarmed.set(s.x, s.z, s.near);
    this.shared.uTogether.value = s.together;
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
    if (!show) return;
    u.uTime.value = time;
    this.renderer.render(this.scene, this.camera);
  }
}
