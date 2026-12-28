import {
  BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, ClampToEdgeWrapping, CylinderGeometry, DoubleSide, HalfFloatType, InstancedBufferAttribute,
  InstancedBufferGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  Quaternion, RGBAFormat, RepeatWrapping, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, TextureLoader, Vector2, Vector3, Vector4, WebGLRenderer,
  WebGLRenderTarget, type Texture,
} from 'three';
import { quadVertex, waterFragment } from '../spring/shaders';
import type { Spot } from '../walkthrough';
import type { Light } from './cycle';
import {
  bloomFragment, bloomVertex, bridgeFragment, bridgeVertex, canvasFragment, domeFragment, domeVertex, flatVertex, irisFragment, irisVertex, padFragment, padVertex,
  panoFragment, pondFragment, strokeFragment, strokeVertex, willowFragment, willowVertex, worldUv,
} from './shaders';
import { ARC, HALF, HIGH, LOW, ROOM_R, angleAt } from './walk';

const HITS = 8;
const STEP = 1 / 60;
/** 그림 여섯 점 — 세 점씩 이어 붙인 띠 두 장 */
const STRIPS = ['/exhibitions/monet/day-a.jpg', '/exhibitions/monet/day-b.jpg'];
/** 그림을 두른 가는 틀의 폭(m) */
const RIM = 0.07;

/** 씨앗값이 같으면 늘 같은 정원이 된다 */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** 그림 여섯 점이 둘러선 연못 정원 */
export class Room {
  readonly camera = new PerspectiveCamera(66, 1, 0.05, 160);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly water: [WebGLRenderTarget, WebGLRenderTarget];
  private readonly waterScene = new Scene();
  /** 하늘과 나무의 색만 그려 두는 그림판 */
  private readonly pano: WebGLRenderTarget;
  private readonly panoScene = new Scene();
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly strips: Texture[];
  private readonly shared = {
    uTime: { value: 0 }, uSun: { value: 0 }, uDay: { value: 1 }, uShow: { value: 0 }, uMist: { value: 0 }, uBloom: { value: 0 },
    uSunDir: { value: new Vector3(0, 1, 0) }, uMoonDir: { value: new Vector3(0, 1, 0) },
    uZenith: { value: new Vector3() }, uHorizon: { value: new Vector3() }, uGlow: { value: new Vector3() }, uLeaf: { value: new Vector3() },
    uMe: { value: new Vector2() }, uR: { value: ROOM_R },
    uWater: { value: null as Texture | null }, uPano: { value: null as Texture | null }, uDayA: { value: null as Texture | null }, uDayB: { value: null as Texture | null },
  };
  private readonly step: ShaderMaterial;
  private readonly waiting: Vector4[] = [];
  private loaded = 0;
  private owed = 0;
  private scale = 1;
  /** 하늘 그림판을 마지막으로 그린 시각과 그 뒤로 지난 장면 */
  private painted = -9;
  private stale = 9;

  constructor(canvas: HTMLCanvasElement, small: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    const cells = small ? 192 : 288;
    const target = () => new WebGLRenderTarget(cells, cells, {
      type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false,
    });
    this.water = [target(), target()];
    this.step = new ShaderMaterial({
      vertexShader: quadVertex, fragmentShader: waterFragment, depthTest: false, depthWrite: false,
      uniforms: {
        uPrev: { value: null }, uCell: { value: new Vector2(1 / cells, 1 / cells) }, uPush: { value: 0 }, uR: this.shared.uR,
        uHits: { value: Array.from({ length: HITS }, () => new Vector4(0, 0, 1, 0)) },
      },
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.step);
    quad.frustumCulled = false;
    this.waterScene.add(quad);

    const sharp = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const loader = new TextureLoader();
    this.strips = STRIPS.map((url) => {
      const t = loader.load(url, () => { this.loaded += 1; });
      t.colorSpace = SRGBColorSpace;
      t.wrapS = ClampToEdgeWrapping;
      t.wrapT = ClampToEdgeWrapping;
      t.minFilter = LinearMipmapLinearFilter;
      t.anisotropy = sharp;
      return t;
    });
    [this.shared.uDayA.value, this.shared.uDayB.value] = this.strips;

    this.pano = new WebGLRenderTarget(small ? 448 : 768, small ? 128 : 224, {
      type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping,
    });
    this.shared.uPano.value = this.pano.texture;
    const plate = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      vertexShader: flatVertex, fragmentShader: panoFragment, uniforms: this.shared, depthTest: false, depthWrite: false,
    }));
    plate.frustumCulled = false;
    this.panoScene.add(plate);
    this.build(small);
  }

  private paint(vertexShader: string, fragmentShader: string, more: Partial<ShaderMaterial> = {}, lite = false) {
    return new ShaderMaterial({
      vertexShader, fragmentShader, uniforms: this.shared, side: DoubleSide,
      defines: { HALF: HALF.toFixed(6), LOW: LOW.toFixed(3), HIGH: HIGH.toFixed(3), ...(lite ? { LITE: 1 } : {}) },
      ...more,
    });
  }

  private build(small: boolean) {
    const rand = dice(20261228);
    const spread = (from: number, to: number) => from + (to - from) * rand();
    const add = (mesh: Mesh, order = 0) => {
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.scene.add(mesh);
    };
    /** 같은 모양을 자리마다 */
    const many = (base: BufferGeometry, places: number[][], extra: Record<string, [Float32Array, number]> = {}) => {
      const shape = new InstancedBufferGeometry();
      shape.index = base.index;
      Object.entries(base.attributes).forEach(([name, a]) => shape.setAttribute(name, a));
      shape.setAttribute('aPad', new InstancedBufferAttribute(new Float32Array(places.flat()), 4));
      shape.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(places.length * 4).map(() => rand()), 4));
      Object.entries(extra).forEach(([name, [data, size]]) => shape.setAttribute(name, new InstancedBufferAttribute(data, size)));
      shape.instanceCount = places.length;
      return shape;
    };

    // 연못이 먼저 — 그림과 풀이 물을 가린 자리는 물을 그리지 않게, 하늘은 맨 나중에
    const pond = new Mesh(new CircleGeometry(60, 96), this.paint(worldUv, pondFragment));
    pond.rotation.x = -Math.PI / 2;
    add(pond, 5);
    add(new Mesh(new SphereGeometry(120, 32, 16), this.paint(domeVertex, domeFragment, {}, small)), 6);

    // 원작 여섯 점 — 연못을 따라 살짝 굽은 화폭
    for (let i = 0; i < 6; i += 1) {
      const half = HALF + RIM / ROOM_R;
      const tall = HIGH - LOW + RIM * 2;
      // CylinderGeometry의 각은 +z에서 +x 쪽으로 잰다
      const face = new Mesh(new CylinderGeometry(ROOM_R, ROOM_R, tall, 40, 1, true, Math.PI / 2 - angleAt(i) - half, half * 2), this.paint(worldUv, canvasFragment));
      face.position.y = (LOW + HIGH) / 2;
      add(face);
    }

    // 연잎 — 몇 군데에 무리 지어 떠 있고 드문드문 흩어진다
    const pads: number[][] = [];
    const flowers: number[][] = [];
    const colonies = Array.from({ length: small ? 15 : 26 }, (_, i) => {
      const r = i % 5 < 3 ? spread(2.9, 6.9) : spread(8.5, 17);
      const a = rand() * Math.PI * 2;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, wide: spread(0.6, 1.7) * (r > 8 ? 1.7 : 1) };
    });
    const room = (x: number, z: number, size: number) => pads.every((p) => Math.hypot(p[0] - x, p[1] - z) > (p[2] + size) * 0.8);
    for (let n = 0; n < (small ? 1500 : 4200); n += 1) {
      const c = colonies[Math.floor(rand() * colonies.length)];
      const a = rand() * Math.PI * 2;
      const r = c.wide * Math.sqrt(rand()) * spread(0.5, 1.25);
      const [x, z] = [c.x + Math.cos(a) * r * 1.3, c.z + Math.sin(a) * r * 0.8];
      const far = Math.hypot(x, z);
      const size = spread(0.11, 0.3) * (far > 8 ? 1.4 : 1);
      if (Math.abs(far - ROOM_R) < 0.25 || !room(x, z, size)) continue;
      pads.push([x, z, size, rand() * 6.28]);
      if (rand() < 0.17) flowers.push([x + spread(-0.1, 0.1), z + spread(-0.1, 0.1), spread(0.1, 0.17), rand() * 6.28]);
    }
    add(new Mesh(many(this.leaf(small ? 14 : 22), pads), this.paint(padVertex, padFragment)));
    add(new Mesh(many(this.flower(), flowers), this.paint(bloomVertex, bloomFragment)));

    // 그림 사이마다 버들가지가 늘어진다. 달이 뜨는 자리(5와 6 사이)는 비워 둔다
    const strands: number[][] = [];
    const reeds: number[][] = [];
    for (let g = 0; g < 6; g += 1) {
      const middle = angleAt(g + 0.5);
      const count = g === 5 ? 3 : g === 2 ? 10 : 34;
      for (let n = 0; n < (small ? Math.ceil(count / 2) : count); n += 1) {
        const a = middle + spread(-0.27, 0.27) * (g === 5 ? 1.25 : 1);
        const r = spread(7.9, 10.6);
        const top = spread(6.6, 9.2);
        strands.push([Math.cos(a) * r, Math.sin(a) * r, spread(0.45, 0.93) * top, top]);
      }
      for (let n = 0; n < (small ? 26 : 64); n += 1) {
        const a = middle + spread(-0.24, 0.24);
        const r = spread(7.9, 11.5);
        reeds.push([Math.cos(a) * r, Math.sin(a) * r, spread(0.55, 1.35), rand() < 0.34 ? 1 : 0]);
      }
    }
    // 그림 위로 넘어온 짧은 가지와 그림 발치의 낮은 풀
    for (let n = 0; n < (small ? 34 : 84); n += 1) {
      const a = rand() * Math.PI * 2;
      strands.push([Math.cos(a) * 7.95, Math.sin(a) * 7.95, spread(0.7, 1.9), spread(6.4, 7.4)]);
    }
    for (let n = 0; n < (small ? 90 : 230); n += 1) {
      const a = rand() * Math.PI * 2;
      const r = spread(7.05, 7.42);
      reeds.push([Math.cos(a) * r, Math.sin(a) * r, spread(0.24, 0.56), rand() < 0.12 ? 1 : 0]);
    }
    const card = new PlaneGeometry(1, 1, 1, 8);
    add(new Mesh(many(card, strands), this.paint(willowVertex, willowFragment)));
    add(new Mesh(many(new PlaneGeometry(1, 1, 1, 4), reeds), this.paint(irisVertex, irisFragment)));
    add(this.bridge());

    const count = small ? 420 : 1200;
    const owner = new Float32Array(count).map((_, i) => i % 6);
    add(new Mesh(many(new PlaneGeometry(1, 1), Array.from({ length: count }, () => [0, 0, 0, 0]), { aWork: [owner, 1] }), this.paint(strokeVertex, strokeFragment, {
      transparent: true, depthWrite: false,
    })), 7);
  }

  /** 연잎 한 장 — 한쪽이 갈라진 둥근 잎 */
  private leaf(parts: number) {
    const at: number[] = [];
    const index: number[] = [];
    const rings = [0.45, 0.8, 1];
    at.push(0, 0, 0);
    rings.forEach((r) => {
      for (let i = 0; i <= parts; i += 1) {
        const a = 0.16 + (i / parts) * (Math.PI * 2 - 0.32);
        at.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      }
    });
    const row = parts + 1;
    for (let i = 0; i < parts; i += 1) {
      index.push(0, 1 + i, 2 + i);
      for (let k = 0; k < rings.length - 1; k += 1) {
        const p = 1 + k * row + i;
        index.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
      }
    }
    return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3)).setIndex(index);
  }

  /** 수련꽃 한 송이 — 세 겹의 꽃잎. 모양은 셰이더가 벌리고 오므린다 */
  private flower() {
    const at: number[] = [];
    const petal: number[] = [];
    const index: number[] = [];
    const cuts = 4;
    [10, 8, 6].forEach((n, layer) => {
      for (let i = 0; i < n; i += 1) {
        const first = at.length / 3;
        for (let k = 0; k <= cuts; k += 1) {
          for (const x of [-1, 0, 1]) {
            at.push(x, 0, 0);
            petal.push(layer / 2, ((i + layer * 0.5) / n) * Math.PI * 2, k / cuts);
          }
        }
        for (let k = 0; k < cuts; k += 1) {
          for (let x = 0; x < 2; x += 1) {
            const p = first + k * 3 + x;
            index.push(p, p + 1, p + 3, p + 1, p + 4, p + 3);
          }
        }
      }
    });
    return new BufferGeometry()
      .setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
      .setAttribute('aPetal', new BufferAttribute(new Float32Array(petal), 3))
      .setIndex(index);
  }

  /** 한낮과 오후 사이, 연못 건너의 둥근 다리 */
  private bridge() {
    const parts: Matrix4[] = [];
    const a = angleAt(2.5);
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    const along = new Vector3(-out.z, 0, out.x);
    const base = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), along);
    const arch = (t: number) => 0.55 + 1.15 * (1 - t * t);
    const put = (t: number, depth: number, up: number, size: [number, number, number], tilt = 0) => {
      const turn = base.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), tilt));
      const at = out.clone().multiplyScalar(13 + depth).addScaledVector(along, t * 5).setY(arch(t) + up);
      parts.push(new Matrix4().compose(at, turn, new Vector3(...size)));
    };
    const cuts = 28;
    for (let i = 0; i < cuts; i += 1) {
      const t = ((i + 0.5) / cuts) * 2 - 1;
      const tilt = Math.atan2(-2.3 * t, 5);
      put(t, 0, 0, [0.34, 0.07, 1.5], tilt);
      for (const side of [-0.72, 0.72]) {
        put(t, side, -0.12, [0.39, 0.16, 0.08], tilt);
        put(t, side, 0.52, [0.39, 0.05, 0.05], tilt);
        put(t, side, 0.95, [0.39, 0.08, 0.09], tilt);
        if (i % 4 === 1) put(t, side, 0.42, [0.09, 1.14, 0.09]);
      }
    }
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), this.paint(bridgeVertex, bridgeFragment), parts.length);
    parts.forEach((m, i) => mesh.setMatrixAt(i, m));
    return mesh;
  }

  /** 물에 닿은 자리 — 다음 물결 계산에 들어간다 */
  touch(x: number, z: number, size: number, strength: number) {
    if (this.waiting.length < HITS * 3) this.waiting.push(new Vector4(x, z, size, strength));
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // 세로 화면에서도 그림 한 점이 가로로 다 들어오게
    this.camera.fov = width < height ? 84 : 66;
    this.camera.updateProjectionMatrix();
  }

  /** 이 방에는 화면 점 크기에 맞추는 것이 없다 */
  lens() {}

  /** 느린 기기에서는 그리는 크기를 줄인다. 더 줄일 수 없으면 false */
  soften() {
    if (this.scale < 0.55) return false;
    this.scale *= 0.82;
    return true;
  }

  /** 그림을 다 받았는지 */
  get ready() {
    return this.loaded === STRIPS.length;
  }

  close() {
    this.scene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as ShaderMaterial).dispose();
      }
    });
    this.step.dispose();
    this.pano.dispose();
    this.panoScene.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as ShaderMaterial).dispose(); } });
    this.water.forEach((w) => w.dispose());
    this.strips.forEach((t) => t.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // 여러 번 드나들어도 브라우저의 그래픽 자리를 차지하지 않게
  }

  /** 화면이 아닌 제 그림판에 그린다 — 헤드셋을 쓴 동안에도 두 눈 화면을 건드리지 않게 */
  private aside(target: WebGLRenderTarget, scene: Scene) {
    const screen = this.renderer.getRenderTarget();
    const worn = this.renderer.xr.enabled;
    this.renderer.xr.enabled = false;
    this.renderer.setRenderTarget(target);
    this.renderer.render(scene, this.flat);
    this.renderer.setRenderTarget(screen);
    this.renderer.xr.enabled = worn;
  }

  private flow() {
    const hits = this.step.uniforms.uHits.value as Vector4[];
    for (const h of hits) h.copy(this.waiting.shift() ?? h.set(0, 0, 1, 0));
    this.step.uniforms.uPrev.value = this.water[0].texture;
    this.aside(this.water[1], this.waterScene);
    this.water.reverse();
  }

  draw(time: number, dt: number, light: Light, me: Spot, show = true) {
    this.owed = Math.min(this.owed + dt, STEP * 3);
    while (this.owed >= STEP) {
      this.flow();
      this.owed -= STEP;
    }
    // 그림을 다 받으면 천천히 밝아진다
    if (this.ready) this.shared.uShow.value = Math.min(1, this.shared.uShow.value + dt / 1.4);
    if (!show) return;
    const u = this.shared;
    u.uTime.value = time;
    u.uSun.value = light.sun;
    u.uDay.value = light.day;
    u.uMist.value = light.mist;
    u.uBloom.value = light.bloom;
    u.uZenith.value.set(...light.zenith);
    u.uHorizon.value.set(...light.horizon);
    u.uGlow.value.set(...light.glow);
    u.uLeaf.value.set(...light.leaf);
    u.uMe.value.set(me.x, me.z);
    // 해는 관람객 앞 그림의 맞은편에서 비스듬히 비춘다. 달은 밤이 오는 빈 자리에 뜬다
    const aim = (to: Vector3, a: number, high: number) => to.set(Math.cos(a) * Math.cos(high), Math.sin(high), Math.sin(a) * Math.cos(high));
    aim(u.uSunDir.value, angleAt(light.sun) + Math.PI - ARC * 0.55, (light.high * Math.PI) / 180);
    aim(u.uMoonDir.value, angleAt(5.5), 0.36);
    u.uWater.value = this.water[0].texture;
    // 하늘은 천천히 바뀐다 — 해가 움직이는 동안에만 한 장면 걸러, 서 있으면 여덟 장면에 한 번 새로 그린다
    this.stale += 1;
    const moved = Math.abs(light.sun - this.painted);
    if (this.stale >= (moved > 0.05 ? 1 : moved > 0.002 ? 2 : 8)) {
      this.aside(this.pano, this.panoScene);
      this.painted = light.sun;
      this.stale = 0;
    }
    this.renderer.render(this.scene, this.camera);
  }
}
