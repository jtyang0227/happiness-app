import {
  BackSide, BoxGeometry, BufferGeometry, CylinderGeometry, DataTexture, DataUtils, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedBufferAttribute,
  HalfFloatType, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, RGFormat, RepeatWrapping, RedFormat, Scene,
  Matrix3, RGBAFormat, ShaderMaterial, SphereGeometry, TextureLoader, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer, type Texture,
} from 'three';
import type { Look } from './looks';
import { RADIUS, TOWN, fromTown, groundAt, spread } from './overhead';
import { LOTTE, build as buildTown, loft } from './skyline';
import { houseFragment, houseVertex, mistFragment, terrainFragment, terrainVertex } from './overheadShaders';
import {
  barkFragment, bloomFragment, bloomVertex, coastFragment, dropFragment, dropVertex, floatVertex, grassFragment, grassVertex, groundFragment, petalVertex, plain,
  rockFragment, rockVertex, skyFragment, waterFragment,
} from './shaders';
import { BACK, BENCH, SIDE, TREES, height, shore, type Fall } from './walk';

const earthFiles = (small: boolean) =>
  (small ? ['day', 'lit', 'cloud'] : ['day-wide', 'lit-wide', 'cloud']).map((name) => `/exhibitions/falling-earth/${name}.jpg`);

/** 걸을 수 없는 뒤쪽에 선 나무들 — 돌아보면 보인다 */
const BEHIND = [
  { x: 1.6, z: 19, turn: 5.2, size: 1.05 },
  { x: -7.5, z: 23, turn: 1.2, size: 0.95 },
  { x: 12.5, z: 21.5, turn: 3.3, size: 1.12 },
];

/** 늘 같은 자리에 같은 것이 놓이도록 정해진 순서의 난수 */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function board(data: Uint8Array<ArrayBuffer>, size: number, format: typeof RGFormat | typeof RedFormat) {
  const t = new DataTexture(data, size, size, format);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** 잡음 그림판 — 초록 칸은 빨강 칸을 (37, 17)만큼 옮긴 값(셰이더 n3가 한 번에 두 층을 읽는다) */
function noiseBoard() {
  const N = 256;
  const rand = dice(11);
  const one = Uint8Array.from({ length: N * N }, () => rand() * 256);
  const data = new Uint8Array(N * N * 2);
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      data[(y * N + x) * 2] = one[y * N + x];
      data[(y * N + x) * 2 + 1] = one[((y + 17) % N) * N + ((x + 37) % N)];
    }
  }
  return board(data, N, RGFormat);
}

/** 갈라진 땅의 그림판 — 이어 붙는 8×8칸, 값은 가장 가까운 금까지의 거리 */
function veinBoard() {
  const CELLS = 8;
  const N = 512;
  const rand = dice(23);
  const spots = Array.from({ length: CELLS * CELLS }, () => [0.12 + 0.76 * rand(), 0.12 + 0.76 * rand()]);
  const data = new Uint8Array(N * N);
  const near: number[][] = Array.from({ length: 25 }, () => [0, 0, 0]);
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const px = ((x + 0.5) / N) * CELLS;
      const py = ((y + 0.5) / N) * CELLS;
      let first = 0;
      for (let k = 0; k < 25; k += 1) {
        const cx = Math.floor(px) + (k % 5) - 2;
        const cy = Math.floor(py) + Math.floor(k / 5) - 2;
        const s = spots[((cy + CELLS) % CELLS) * CELLS + ((cx + CELLS) % CELLS)];
        const n = near[k];
        n[0] = cx + s[0] - px;
        n[1] = cy + s[1] - py;
        n[2] = n[0] * n[0] + n[1] * n[1];
        if (n[2] < near[first][2]) first = k;
      }
      const a = near[first];
      let edge = 1;
      for (let k = 0; k < 25; k += 1) {
        if (k !== first) {
          const b = near[k];
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          edge = Math.min(edge, (((a[0] + b[0]) / 2) * dx + ((a[1] + b[1]) / 2) * dy) / Math.hypot(dx, dy));
        }
      }
      data[y * N + x] = Math.min(255, edge * 255);
    }
  }
  return board(data, N, RedFormat);
}

interface Tree {
  wood: BufferGeometry;
  /** 꽃송이 — 자리 셋, 그리고 크기·난수 둘·밝기 */
  at: Float32Array;
  seed: Float32Array;
  count: number;
}

/** 벚나무 한 그루 — 뿌리가 (0,0,0). 가지를 갈라 뻗고 가는 가지 끝에 꽃을 얹는다 */
function plant(most: number, sides: number): Tree {
  const rand = dice(7);
  const position: number[] = [];
  const normal: number[] = [];
  const blooms: number[][] = [];
  const limb = (a: Vector3, b: Vector3, r0: number, r1: number) => {
    const d = b.clone().sub(a).normalize();
    const u = new Vector3(0, 0, 1).cross(d).normalize();
    const w = d.clone().cross(u);
    const n = r0 > 0.05 ? sides : 4;
    const put = (j: number, p: Vector3, r: number) => {
      const t = (j / n) * Math.PI * 2;
      const out = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t));
      position.push(p.x + out.x * r, p.y + out.y * r, p.z + out.z * r);
      normal.push(out.x, out.y, out.z);
    };
    for (let i = 0; i < n; i += 1) {
      put(i, a, r0); put(i + 1, a, r0); put(i, b, r1);
      put(i + 1, a, r0); put(i + 1, b, r1); put(i, b, r1);
    }
  };
  const cluster = (p: Vector3, k: number) => {
    const n = k >= 5 ? 34 : k === 4 ? 22 : 10;
    const spread = () => (rand() + rand() + rand() - 1.5) * 0.3;
    for (let i = 0; i < n; i += 1) {
      const dx = spread();
      const dy = spread() * 0.8;
      blooms.push([p.x + dx, p.y + dy, p.z + spread(), 0.014 + rand() * 0.017, rand(), rand(), Math.min(1, Math.max(0, 0.45 + dy * 1.3 + dx * 0.7))]);
    }
  };
  const grow = (from: Vector3, toward: Vector3, long: number, thick: number, k: number) => {
    const n = k === 0 ? 7 : 4;
    let p = from;
    const dir = toward.clone();
    for (let i = 0; i < n; i += 1) {
      dir.add(new Vector3((rand() - 0.5) * 0.34, (rand() - 0.5) * 0.2 + (k > 2 ? -0.05 : 0.03), (rand() - 0.5) * 0.34)).normalize();
      const next = p.clone().addScaledVector(dir, long / n);
      limb(p, next, thick * (1 - (0.42 * i) / n), thick * (1 - (0.42 * (i + 1)) / n));
      p = next;
      if (k >= 3) cluster(p, k);
    }
    if (k === 5) return;
    const arms = k === 0 ? 5 : k > 3 ? 2 : 3;
    for (let i = 0; i < arms; i += 1) {
      const a = rand() * Math.PI * 2;
      const wide = k === 0 ? 0.85 : 0.75;
      const arm = dir.clone().multiplyScalar(0.75)
        .add(new Vector3(Math.cos(a) * wide + (k < 2 ? 0.28 : 0), (k < 2 ? 0.18 : -0.02) + rand() * 0.25, Math.sin(a) * wide)).normalize();
      grow(p, arm, long * (0.7 + rand() * 0.24), thick * 0.56, k + 1);
    }
  };
  grow(new Vector3(0, -0.12, 0), new Vector3(0.16, 1, -0.05).normalize(), 2, 0.2, 0);

  const wood = new BufferGeometry();
  wood.setAttribute('position', new Float32BufferAttribute(position, 3));
  wood.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  // 꽃을 줄일 때는 고르게 솎고, 그만큼 송이를 키운다
  const count = Math.min(most, blooms.length);
  const plump = Math.min(1.5, Math.sqrt(blooms.length / count));
  const at = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    const b = blooms[Math.floor((i * blooms.length) / count)];
    at.set([b[0], b[1], b[2]], i * 3);
    seed.set([b[3] * plump, b[4], b[5], b[6]], i * 4);
  }
  return { wood, at, seed, count };
}

/** 땅의 판 — 가까운 물가는 촘촘하게, 먼 곳은 성기게 */
function land() {
  const W = 240;
  const D = 220;
  const g = new PlaneGeometry(1, 1, W, D);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const s = p.getX(i) * 2;
    const t = -p.getY(i) * 2;
    const x = 12 * s + 90 * s ** 3;
    const z = 4 + 16 * t + 100 * t ** 3;
    p.setXYZ(i, x, height(x, z), z);
  }
  return g;
}

/** 머리 위 땅의 그림판 — 높이·물·도시. 칸은 가운데가 촘촘하다 */
function mapBoard(N: number) {
  const data = new Uint16Array(N * N * 4);
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const g = groundAt(spread(((x + 0.5) / N) * 2 - 1), spread(((y + 0.5) / N) * 2 - 1));
      [g.height, g.wet, g.town, g.crest].forEach((k, i) => { data[(y * N + x) * 4 + i] = DataUtils.toHalfFloat(k); });
    }
  }
  const t = new DataTexture(data, N, N, RGBAFormat, HalfFloatType);
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** 머리 위 땅의 판. lift가 있으면 그 높이의 납작한 구름 판 */
function sheet(cells: number, lift?: number) {
  const g = new PlaneGeometry(1, 1, cells, cells);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const u = spread(p.getX(i) * 2);
    const v = spread(p.getY(i) * 2);
    p.setXYZ(i, u, v, lift ?? groundAt(u, v).height);
  }
  return g;
}

/** 내려오는 지구의 호숫가 — 땅·물·벚나무·의자, 그리고 하늘 전체를 덮는 또 하나의 지구 */
export class Lake {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 1200);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly shared;
  private readonly boards: Texture[];
  private readonly touched = new Vector4(0, 0, 99, 0);
  private readonly ball = new Vector4(0, 1, 0, 0.1);
  private readonly face = new Vector4();
  /** 가까이 내려온 땅 — 산맥과 도시. 호수에 비칠 때는 이것만 한 번 더 그린다 */
  private readonly above = new Group();
  private readonly solid: ShaderMaterial[] = [];
  private coast!: Mesh;
  private readonly axes = new Matrix3();
  private readonly core = new Vector3();
  private readonly mirror = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
  private readonly screen = new Vector2();
  private loaded = 0;
  private scale = 1;
  private px = 600;
  /** 지구 그림의 한 라디안이 몇 칸인지 — 화면 크기에 맞는 선명도를 고르는 데 쓴다 */
  private grain = 326;

  constructor(canvas: HTMLCanvasElement, small: boolean, look: Look) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    const loader = new TextureLoader();
    const earth = earthFiles(small).map((url, i) => {
      const t = loader.load(url, (done) => {
        this.loaded += 1;
        if (i === 0) this.grain = (done.image as HTMLImageElement).width / (Math.PI * 2);
      });
      t.wrapS = RepeatWrapping;
      t.minFilter = LinearMipmapLinearFilter;
      return t;
    });
    const noise = noiseBoard();
    const vein = veinBoard();
    const map = mapBoard(small ? 384 : 640);
    this.boards = [...earth, noise, vein, map];
    const raw = (c: readonly number[]) => ({ value: new Vector3(c[0], c[1], c[2]) });
    const soft = (c: readonly number[]) => ({ value: new Vector3(c[0] ** 1.9, c[1] ** 1.9, c[2] ** 1.9) });
    this.shared = {
      uLow: soft(look.low), uMid: soft(look.mid), uTop: soft(look.top), uHill: soft(look.hill), uMist: soft(look.mist), uGlow: soft(look.glow),
      uBloom: soft(look.bloom), uShade: soft(look.shade), uSun: raw(look.sun), uBark: raw(look.bark), uGround: raw(look.ground),
      uExposure: { value: look.exposure }, uStars: { value: look.stars }, uHaze: { value: look.haze }, uNight: { value: look.night },
      uTime: { value: 0 }, uShow: { value: 0 }, uWhite: { value: 0 }, uLift: { value: 0 }, uHeat: { value: 0 }, uFront: { value: 0 }, uCrack: { value: 0 },
      uRain: { value: 0 }, uRocks: { value: 0 }, uDrift: { value: 0 }, uRise: { value: 0 },
      uBall: { value: this.ball }, uFace: { value: this.face }, uSize: { value: 0.1 }, uDetail: { value: 0 },
      uDay: { value: earth[0] }, uLit: { value: earth[1] }, uCloud: { value: earth[2] }, uNoise: { value: noise }, uVein: { value: vein },
      uMap: { value: map }, uAxes: { value: this.axes }, uCore: { value: this.core }, uNear: { value: 0 }, uFlip: { value: 1 },
      uMirror: { value: null as Texture | null }, uMirrored: { value: 0 }, uScreen: { value: this.screen },
      uTouch: { value: this.touched }, uTrees: { value: TREES.map((t) => new Vector2(t.x, t.z)) },
    };
    this.build(small);
  }

  private paint(vertexShader: string, fragmentShader: string, more: Partial<ConstructorParameters<typeof ShaderMaterial>[0]> = {}) {
    return new ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.shared, ...more });
  }

  /** 같은 모양을 count개 — at은 자리 셋, seed는 저마다 다른 값 넷 */
  private many(base: BufferGeometry, at: Float32Array, seed: Float32Array, material: ShaderMaterial) {
    const shape = new InstancedBufferGeometry();
    shape.index = base.index;
    Object.entries(base.attributes).forEach(([name, a]) => shape.setAttribute(name, a));
    shape.setAttribute('aAt', new InstancedBufferAttribute(at, 3));
    shape.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
    shape.instanceCount = at.length / 3;
    const m = new Mesh(shape, material);
    m.frustumCulled = false;
    return m;
  }

  private build(small: boolean) {
    const rand = dice(20261225);
    /** make가 자리와 값을 주면 담고, null이면 버린다 */
    const strew = (count: number, make: () => number[] | null) => {
      const rows: number[][] = [];
      for (let i = 0; i < count; i += 1) {
        const row = make();
        if (row) rows.push(row);
      }
      return [Float32Array.from(rows.flatMap((r) => r.slice(0, 3))), Float32Array.from(rows.flatMap((r) => r.slice(3, 7)))] as const;
    };
    const card = new PlaneGeometry(1, 1);

    // 하늘과 물은 맨 나중에 — 나무와 땅에 가린 자리는 셈하지 않는다
    const sky = new Mesh(new SphereGeometry(500, 24, 12), this.paint(plain, skyFragment, { side: BackSide, depthWrite: false, defines: { OCTAVES: small ? 4 : 5 } }));
    sky.renderOrder = 6;
    sky.frustumCulled = false;
    const water = new Mesh(new PlaneGeometry(900, 900), this.paint(plain, waterFragment));
    water.rotation.x = -Math.PI / 2;
    water.renderOrder = 5;
    const ground = new Mesh(land(), this.paint(plain, groundFragment));
    ground.renderOrder = 3;
    ground.frustumCulled = false;

    const grass = this.many(new PlaneGeometry(1, 1, 1, 2), ...strew(small ? 7000 : 16000, () => {
      const x = (rand() * 2 - 1) * (SIDE + 5);
      const z = shore(x) + 0.12 + rand() ** 1.5 * (BACK + 4 - shore(x));
      return [x, height(x, z) - 0.01, z, 0.05 + 0.15 * rand() ** 2, rand(), rand(), rand()];
    }), this.paint(grassVertex, grassFragment, { side: DoubleSide }));

    const { wood, at, seed } = plant(small ? 5200 : 11000, small ? 7 : 10);
    const bark = this.paint(plain, barkFragment);
    const petals = this.paint(bloomVertex, bloomFragment, { side: DoubleSide, defines: { FLOWER: '' } });
    const crown = this.many(card, at, seed, petals).geometry;
    // 꽃송이까지 담는 공 — 보이지 않는 나무는 그리지 않는다
    wood.computeBoundingSphere();
    crown.boundingSphere = wood.boundingSphere!.clone();
    crown.boundingSphere.radius += 0.8;
    [...TREES, ...BEHIND].forEach((t) => {
      const tree = new Group();
      tree.add(new Mesh(wood, bark), new Mesh(crown, petals));
      tree.position.set(t.x, height(t.x, t.z), t.z);
      tree.rotation.y = t.turn;
      tree.scale.setScalar(t.size);
      this.scene.add(tree);
    });

    const petal = this.paint(petalVertex, bloomFragment, { side: DoubleSide });
    const drifting = this.many(card, ...strew(small ? 1000 : 1900, () =>
      [(rand() * 2 - 1) * 9 - 0.5, rand(), 13 - rand() * 24, 0.013 + rand() * 0.016, rand(), rand(), rand()]), petal);
    const afloat = this.many(card, ...strew(small ? 1300 : 2400, () => {
      const x = -10 + rand() * 20;
      const z = shore(x) - 0.1 - rand() ** 2 * 7;
      // 물결에 밀려 군데군데 모인다
      return Math.sin(x * 1.3 + Math.sin(z * 1.1) * 2) < -0.1 ? null : [x, 0.012, z, 0.017 + rand() * 0.014, rand(), rand(), 0.4 + rand() * 0.5];
    }), this.paint(floatVertex, bloomFragment, { side: DoubleSide }));

    const drops = this.many(card, ...strew(small ? 1500 : 3000, () => {
      const z = 2 - rand() ** 1.5 * 26;
      const x = (rand() - 0.5) * (12 - z * 1.1);
      return z > shore(x) - 0.2 ? null : [x, rand(), z, 0.08 + rand() * 0.3, rand(), rand(), rand()];
    }), this.paint(dropVertex, dropFragment, { transparent: true, depthWrite: false, side: DoubleSide }));
    drops.renderOrder = 8;

    const lump = new IcosahedronGeometry(1, 1);
    const p = lump.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) {
      const k = 0.75 + 0.5 * Math.abs(Math.sin(p.getX(i) * 91 + p.getY(i) * 57 + p.getZ(i) * 33));
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    const rocks = this.many(lump, ...strew(small ? 34 : 60, () => {
      const x = (rand() * 2 - 1) * 8;
      const z = shore(x) + 1.2 - rand() * 7;
      return [x, Math.max(-0.35, height(x, z)), z, 0.05 + rand() * rand() * 0.27, rand(), rand(), rand()];
    }), this.paint(rockVertex, rockFragment));

    const bench = new Group();
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new Mesh(new BoxGeometry(w, h, d), bark);
      m.position.set(x, y, z);
      bench.add(m);
    };
    [-0.13, 0, 0.13].forEach((z) => box(1.5, 0.035, 0.11, 0, 0.43, z));
    [-0.62, 0.62].forEach((x) => [-0.13, 0.13].forEach((z) => box(0.05, 0.43, 0.05, x, 0.21, z)));
    bench.position.set(BENCH.x, height(BENCH.x, BENCH.z), BENCH.z);
    bench.rotation.y = BENCH.turn;

    // 머리 위의 땅 — 다 가까워지면 불투명하게 그려 뒤의 하늘을 셈하지 않는다
    const lotte = fromTown(LOTTE.a, LOTTE.b);
    const defines = { TOWER: `vec2(${lotte.u.toFixed(2)}, ${lotte.v.toFixed(2)})`, RADIUS: RADIUS.toFixed(1), TURN: TOWN.turn.toFixed(4), BLOCK: TOWN.block.toFixed(1), CRAGS: small ? 3 : 5 };
    const over = { side: DoubleSide, transparent: true, defines };
    const terrain = new Mesh(sheet(small ? 170 : 300), this.paint(terrainVertex, terrainFragment, over));
    terrain.renderOrder = 6.1;
    // 건물 — 네모·둥근 덩어리와 롯데월드타워의 몸통으로 나눠 한 번씩에 그린다
    const body = loft(small ? 16 : 28, small ? 36 : 64);
    const shell = new BufferGeometry();
    shell.setAttribute('position', new Float32BufferAttribute(body.position, 3));
    shell.setAttribute('normal', new Float32BufferAttribute(body.normal, 3));
    shell.setAttribute('uv', new Float32BufferAttribute(body.uv, 2));
    shell.setIndex(body.index);
    const parts = buildTown(rand, small);
    const towns = ([
      ['box', new BoxGeometry(1, 1, 1), {}],
      ['round', new CylinderGeometry(0.5, 0.5, 1, small ? 12 : 24).rotateX(Math.PI / 2), { ROUND: '' }],
      ['loft', shell, { LOFT: '' }],
    ] as const).map(([shape, base, kind]) => {
      const own = parts.filter((p) => p.shape === shape);
      const m = this.many(base, Float32Array.from(own.flatMap((p) => p.at)), Float32Array.from(own.flatMap((p) => [...p.size, p.rand])),
        this.paint(houseVertex, houseFragment, { ...over, defines: { ...defines, ...kind } }));
      m.geometry.setAttribute('aForm', new InstancedBufferAttribute(Float32Array.from(own.flatMap((p) => [...p.top, p.skin, p.foot])), 4));
      m.renderOrder = 6.2;
      return m;
    });
    const mist = new Mesh(sheet(40, 62), this.paint(terrainVertex, mistFragment, { ...over, depthWrite: false }));
    mist.renderOrder = 6.3;
    [terrain, mist].forEach((m) => { m.frustumCulled = false; });
    this.solid.push(...[terrain, ...towns].map((m) => m.material as ShaderMaterial));
    this.above.add(terrain, ...towns, mist);
    // 산과 불빛은 그 앞에 다시 — 지평선 둘레의 띠만
    this.coast = new Mesh(new SphereGeometry(480, 32, 6, 0, Math.PI * 2, 1.05, 0.56), this.paint(plain, coastFragment,
      { side: BackSide, transparent: true, depthWrite: false, defines: { OCTAVES: small ? 3 : 4 } }));
    this.coast.renderOrder = 6.4;
    this.coast.frustumCulled = false;

    this.scene.add(this.above, this.coast, ground, water, sky, grass, drifting, afloat, drops, rocks, bench);
  }

  /** 디디거나 누른 자리 — 둘레의 풀이 눕고 꽃잎이 일어난다 */
  touch(x: number, z: number, _size = 0.26, strength = 0.085) {
    this.touched.set(x, z, 0, Math.min(1, strength * 9));
  }

  resize(width: number, height_: number, ratio: number) {
    this.renderer.setPixelRatio(ratio * this.scale);
    this.renderer.setSize(width, height_, false);
    this.camera.aspect = width / height_;
    this.camera.fov = width < height_ ? 84 : 70;
    this.camera.updateProjectionMatrix();
    const half = 0.5 * ratio * this.scale;
    this.mirror.setSize(Math.max(4, Math.round(width * half)), Math.max(4, Math.round(height_ * half)));
    this.renderer.getDrawingBufferSize(this.screen);
    this.lens((height_ * ratio * this.scale) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
  }

  /** 지구 그림을 화면에 맞는 선명도로 읽는다 */
  lens(px: number) {
    this.px = px;
  }

  /** 느린 기기에서는 그리는 크기를 줄인다. 더 줄일 수 없으면 false */
  soften() {
    if (this.scale < 0.55) return false;
    this.scale *= 0.82;
    return true;
  }

  close() {
    const seen = new Set<{ dispose(): void }>(this.boards);
    this.scene.traverse((o) => {
      if (o instanceof Mesh) {
        seen.add(o.geometry);
        seen.add(o.material as ShaderMaterial);
      }
    });
    seen.forEach((s) => s.dispose());
    this.mirror.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // 여러 번 드나들어도 브라우저의 그래픽 자리를 차지하지 않게
  }

  draw(time: number, dt: number, fall: Fall, show = true) {
    const u = this.shared;
    // 지구 그림이 오면 어둠에서 서서히 밝아진다
    if (this.loaded === 3) u.uShow.value = Math.min(1, u.uShow.value + dt / 1.6);
    this.touched.z += dt;
    // 떨어지던 꽃잎이 느려지다 하늘로 되돌아 오른다
    u.uDrift.value += dt * (-0.35 + 1.45 * fall.lift);
    u.uRise.value += dt * (0.8 + 2.4 * fall.rain);
    if (!show) return;
    u.uTime.value = time;
    this.ball.set(Math.sin(fall.az) * Math.cos(fall.el), Math.sin(fall.el), -Math.cos(fall.az) * Math.cos(fall.el), Math.sin(fall.size));
    this.face.set(fall.lon, fall.tilt, fall.lat, 0);
    u.uSize.value = fall.size;
    u.uDetail.value = Math.log2(this.grain / (this.px * fall.size));
    u.uLift.value = fall.lift;
    u.uRain.value = fall.rain;
    u.uRocks.value = fall.rocks;
    u.uHeat.value = fall.heat;
    u.uFront.value = fall.front;
    u.uCrack.value = fall.crack;
    u.uWhite.value = fall.white;
    this.over(fall);
    this.renderer.render(this.scene, this.camera);
  }

  /** 지구가 가까워지면 산과 도시가 선 진짜 땅을 그 자리에 놓고, 호수에 비친 모습을 먼저 그린다 */
  private over(fall: Fall) {
    const u = this.shared;
    const here = fall.near > 0;
    this.above.visible = here;
    this.coast.visible = here;
    u.uNear.value = fall.near;
    u.uMirrored.value = 0;
    if (!here) return;
    this.solid.forEach((m) => { m.transparent = fall.near < 1; });
    const toward = new Vector3(this.ball.x, this.ball.y, this.ball.z);
    // 안쪽 축은 우리 쪽, 두 번째 축은 호수 너머 쪽
    const inner = toward.clone().negate();
    const ahead = new Vector3(0, 0, -1).addScaledVector(inner, inner.z).normalize();
    const side = ahead.clone().cross(inner);
    this.axes.set(side.x, ahead.x, inner.x, side.y, ahead.y, inner.y, side.z, ahead.z, inner.z);
    this.core.set(0, 2, 9).addScaledVector(toward, RADIUS / Math.sin(fall.size));
    // 헤드셋은 눈이 둘이라 비친 그림을 따로 그리지 않는다
    if (this.renderer.xr.isPresenting) return;
    const before = this.renderer.getRenderTarget();
    u.uFlip.value = -1;
    this.renderer.setRenderTarget(this.mirror);
    this.renderer.setClearColor(0, 0);
    this.renderer.clear();
    this.renderer.render(this.above, this.camera);
    this.renderer.setRenderTarget(before);
    u.uFlip.value = 1;
    u.uMirror.value = this.mirror.texture;
    u.uMirrored.value = 1;
  }
}
