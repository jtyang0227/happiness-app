import {
  AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, CylinderGeometry, DataTexture, DoubleSide, Float32BufferAttribute, FloatType, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh, PerspectiveCamera, PlaneGeometry, RGBAFormat, RGFormat, RepeatWrapping, Scene, ShaderMaterial, Sphere, SphereGeometry, Vector2,
  Vector3, Vector4, WebGLRenderer, type Texture,
} from 'three';
import { plainVertex, skyFragment, skyVertex, veilFragment, veilVertex } from './base';
import { NAMSAN, REACH, knoll, landAt } from './city';
import { groundFragment, groundVertex, houseFragment, houseVertex } from './cityShaders';
import {
  FIRES, emberFragment, emberVertex, flameFragment, flameVertex, hanokFragment, hanokVertex, ridgeFragment, tileFragment, tileVertex,
} from './roofShaders';
import { ashFragment, ashVertex, birdFragment, birdVertex, shardFragment, shardVertex } from './fallShaders';
import { CHART, GLOBE, SHARDS, chart, floatAt, poseAt } from './planet';
import { build as buildCity, loft, type Part } from './skyline';
import { BURSTS, HEART, JETS, PYRES, SHOTS, lights } from './volley';
import { LAND, ROOF, roofAt, type Moment } from './walk';
import {
  chunkFragment, chunkVertex, cloudFragment, cloudVertex, flareFragment, flareVertex, heartFragment, heartVertex, jetFragment, jetVertex, ringFragment, ringVertex,
  smokeFragment, smokeVertex, threadFragment, threadVertex,
} from './warShaders';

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
  const t = new DataTexture(data, N, N, RGFormat);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** 또 하나의 지구의 지도 */
function chartBoard() {
  const t = new DataTexture(chart(), CHART, CHART, RGBAFormat);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** 줄마다 한 벌의 값 — 셰이더가 texelFetch로 읽는다 */
function table(rows: number[][]) {
  const wide = rows[0].length / 4;
  const t = new DataTexture(Float32Array.from(rows.flat()), wide, rows.length, RGBAFormat, FloatType);
  t.needsUpdate = true;
  return t;
}

function shape(position: number[], index?: number[], extra: Record<string, [number[], number]> = {}) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  Object.entries(extra).forEach(([name, [data, size]]) => g.setAttribute(name, new Float32BufferAttribute(data, size)));
  if (index) g.setIndex(index);
  if (!extra.normal) g.computeVertexNormals();
  return g;
}

/** (columns+1)×(rows+1)개의 점을 잇는 판. at은 0~1의 자리를 받아 점을 돌려준다 */
function sheet(columns: number, rows: number, at: (s: number, t: number) => [number, number, number]) {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j += 1) {
    for (let i = 0; i <= columns; i += 1) {
      position.push(...at(i / columns, j / rows));
      uv.push(i / columns, j / rows);
      if (i && j) {
        const q = j * (columns + 1) + i;
        const o = q - columns - 1;
        index.push(o - 1, o, q - 1, o, q, q - 1);
      }
    }
  }
  return shape(position, index, { uv: [uv, 2] });
}

/** 도시의 땅 — 넓은 판 하나에 가운데의 산, 관람객의 언덕을 촘촘한 판으로 얹는다 */
function lands(below: boolean, small: boolean) {
  const top = (u: number, v: number): [number, number, number] => [u, v, landAt(u, v, below)];
  const far = REACH + 330;
  const wide = (s: number) => 0.32 * (s * 2 - 1) + 0.68 * (s * 2 - 1) ** 3;
  const n = small ? 110 : 190;
  const g = [sheet(n, n, (s, t) => top(wide(s) * far, wide(t) * far))];
  const m = small ? 60 : 110;
  const ring = (cu: number, cv: number, r: number, lift: number) => sheet(m, Math.round(m * 0.6), (s, t) => {
    const a = s * Math.PI * 2;
    const d = r * t ** 0.8;
    const [u, v, h] = top(cu + d * Math.cos(a), cv + d * Math.sin(a));
    return [u, v, h + lift * (1 - t ** 6)];
  });
  g.push(ring(NAMSAN.u, NAMSAN.v, NAMSAN.r * 1.32, 0.7));
  if (below) g.push(ring(0, -70, 250, 0.4));
  return g;
}

/** 기와 한 장 — 볼록한 수키와와 오목한 암키와. 길이는 z, 앞(−z)이 처마 쪽 */
function tile(convex: boolean, sides: number) {
  const position: number[] = [];
  const index: number[] = [];
  const rings: [number, number][] = convex ? [[0.19, 0.074], [-0.19, 0.088], [-0.19, 0.066]] : [[0.2, 0.125], [-0.2, 0.135]];
  rings.forEach(([z, r], j) => {
    for (let i = 0; i <= sides; i += 1) {
      const a = (i / sides) * Math.PI;
      if (convex) position.push(-Math.cos(a) * r, Math.sin(a) * r, z);
      else position.push(-Math.cos(a) * r, 0.03 - Math.sin(a) * 0.062, z);
      if (i && j) {
        const q = j * (sides + 1) + i;
        const o = q - sides - 1;
        index.push(o - 1, o, q - 1, o, q, q - 1);
      }
    }
  });
  return shape(position, index);
}

/** 길을 따라 쌓은 마루. across는 폭의 방향 */
function ridge(path: Vector3[], across: Vector3, wide: number, tall: (k: number) => number) {
  const section = [[-0.5, 0], [-0.46, 0.8], [-0.3, 0.95], [0, 1], [0.3, 0.95], [0.46, 0.8], [0.5, 0]];
  let walked = 0;
  const run = path.map((p, i) => { walked += i ? p.distanceTo(path[i - 1]) : 0; return walked; });
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  path.forEach((p, j) => {
    const h = tall(j / (path.length - 1));
    section.forEach(([w, y], i) => {
      const at = p.clone().addScaledVector(across, w * wide).setY(p.y + y * h);
      position.push(at.x, at.y, at.z);
      uv.push(run[j], y * h);
      if (i && j) {
        const q = j * section.length + i;
        const o = q - section.length;
        index.push(o - 1, o, q - 1, o, q, q - 1);
      }
    });
  });
  // 두 끝을 막는다
  [0, path.length - 1].forEach((j) => {
    const o = j * section.length;
    for (let i = 1; i < section.length - 1; i += 1) index.push(o, o + i, o + i + 1);
  });
  return shape(position, index, { uv: [uv, 2] });
}

/** 멀리 보이는 한옥 한 채 — 휘어 내린 지붕, 용마루와 내림마루, 벽. 폭·깊이 1, 지붕 높이 1 */
function hanok() {
  const position: number[] = [];
  const part: number[] = [];
  const quad = (kind: number, a: number[], b: number[], c: number[], d: number[]) => {
    [a, b, c, b, d, c].forEach((p) => { position.push(...p); part.push(kind); });
  };
  const at = (x: number, z: number) => {
    const s = Math.abs(z) * 2;
    return [x, 0.94 * (1 - s) ** 1.35 + 0.16 * Math.abs(x * 2) ** 4 * s * s, z];
  };
  const X = 8;
  const Z = 7;
  for (let i = 0; i < X; i += 1) {
    for (let j = -Z; j < Z; j += 1) {
      const x0 = i / X - 0.5;
      const x1 = (i + 1) / X - 0.5;
      const z0 = j / Z / 2;
      const z1 = (j + 1) / Z / 2;
      quad(0, at(x0, z0), at(x1, z0), at(x0, z1), at(x1, z1));
    }
    [-0.5, 0.5].forEach((z) => {
      const a = at(i / X - 0.5, z);
      const b = at((i + 1) / X - 0.5, z);
      quad(1, a, b, [a[0], a[1] - 0.07, z], [b[0], b[1] - 0.07, z]);
    });
  }
  const box = (kind: number, x0: number, x1: number, z0: number, z1: number, low: (x: number, z: number) => number, high: (x: number, z: number) => number) => {
    const p = (x: number, z: number, top: boolean) => [x, top ? high(x, z) : low(x, z), z];
    quad(kind, p(x0, z0, false), p(x1, z0, false), p(x0, z0, true), p(x1, z0, true));
    quad(kind, p(x0, z1, false), p(x1, z1, false), p(x0, z1, true), p(x1, z1, true));
    quad(kind, p(x0, z0, false), p(x0, z1, false), p(x0, z0, true), p(x0, z1, true));
    quad(kind, p(x1, z0, false), p(x1, z1, false), p(x1, z0, true), p(x1, z1, true));
    quad(kind, p(x0, z0, true), p(x1, z0, true), p(x0, z1, true), p(x1, z1, true));
  };
  for (let i = 0; i < 6; i += 1) {
    const x0 = i / 6 - 0.5;
    box(1, x0, x0 + 1 / 6, -0.028, 0.028, () => 0.86, (x) => 1.08 + 0.22 * Math.abs(x * 2) ** 5);
  }
  [-0.47, 0.47].forEach((x) => {
    for (let j = -5; j < 5; j += 1) {
      const z0 = j / 10;
      box(1, x - 0.016, x + 0.016, z0, z0 + 0.1, (a, z) => at(a, z)[1], (a, z) => at(a, z)[1] + 0.12);
    }
  });
  box(2, -0.43, 0.43, -0.37, 0.37, () => -1.3, () => 0.22);
  return shape(position, undefined, { aPart: [part, 1] });
}

/** 전투기 — 길이 1, 앞이 −z */
function jet() {
  const position: number[] = [];
  const tri = (...p: number[][]) => p.forEach((q) => position.push(...q));
  const body: [number, number, number][] = [[-0.5, 0.004, 0], [-0.34, 0.032, 0.004], [-0.16, 0.05, 0.014], [0.12, 0.058, 0.006], [0.4, 0.046, 0], [0.5, 0.034, 0]];
  const n = 8;
  body.forEach(([z, r, y], j) => {
    if (!j) return;
    const [z0, r0, y0] = body[j - 1];
    for (let i = 0; i < n; i += 1) {
      const p = (k: number, zz: number, rr: number, yy: number) => [Math.cos((k / n) * Math.PI * 2) * rr * 1.15, Math.sin((k / n) * Math.PI * 2) * rr * 0.8 + yy, zz];
      tri(p(i, z0, r0, y0), p(i, z, r, y), p(i + 1, z0, r0, y0));
      tri(p(i + 1, z0, r0, y0), p(i, z, r, y), p(i + 1, z, r, y));
      if (j === body.length - 1) tri(p(i, z, r, y), [0, 0, 0.5], p(i + 1, z, r, y));
    }
  });
  [-1, 1].forEach((k) => {
    // 삼각 날개, 뒤 날개, 선 꼬리, 조종석
    tri([k * 0.05, 0, -0.18], [k * 0.36, -0.006, 0.24], [k * 0.05, 0, 0.27]);
    tri([k * 0.36, -0.006, 0.24], [k * 0.35, -0.006, 0.29], [k * 0.05, 0, 0.27]);
    tri([k * 0.05, 0, 0.3], [k * 0.19, -0.004, 0.46], [k * 0.05, 0, 0.48]);
    tri([k * 0.05, 0.03, 0.2], [k * 0.1, 0.18, 0.41], [k * 0.05, 0.03, 0.44]);
    tri([k * 0.1, 0.18, 0.41], [k * 0.1, 0.18, 0.47], [k * 0.05, 0.03, 0.44]);
    tri([0, 0.045, -0.32], [k * 0.028, 0.045, -0.2], [0, 0.082, -0.2]);
    tri([0, 0.082, -0.2], [k * 0.028, 0.045, -0.2], [0, 0.05, -0.02]);
  });
  return shape(position);
}

/** 기와지붕에서 보는 두 서울 — 발아래의 도시와, 거꾸로 매달려 내려오는 같은 도시 */
export class Rooftop {
  readonly camera = new PerspectiveCamera(70, 1, 0.2, 5200);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** 지붕이 비탈이라 관람객 대신 세상을 오르내린다 — 헤드셋에서도 발밑이 맞는다 */
  private readonly world = new Group();
  private readonly uniforms;
  private readonly boards: Texture[];
  private readonly screen = new Vector2();
  private readonly eye = new Vector3();
  private readonly heart = new Vector3(HEART.x, 50, HEART.z);
  private readonly blasts = Array.from({ length: 6 }, () => new Vector4(0, 999, 0, 0));
  private readonly foot = new Vector3();
  private readonly core = new Vector3();
  private readonly sun = new Vector3();
  private readonly turn = new Matrix3();
  /** 그쪽 하늘의 구름 — 우리를 지나친 뒤에는 그리지 않는다 */
  private veil?: Mesh;
  /** 거꾸로 선 서울 — 멀리 있을 때는 그리지 않는다 */
  private readonly upper: Mesh[] = [];
  /** 구역 — 다 내려온 뒤에만 보이지 않는 구역을 덜어 낸다 */
  private readonly cells: Mesh[] = [];
  /** 로켓과 폭발 — 포화 전에는 그리지 않는다 */
  private readonly fight: Mesh[] = [];
  /** 부딪힌 뒤에만 보이는 것 */
  private readonly after: Mesh[] = [];
  private scale = 1;
  private ready = false;
  /** 첫 장면을 그렸는지 */
  private warm = false;

  constructor(canvas: HTMLCanvasElement, private readonly small: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    const shots = table(SHOTS.map((s) => [...s.a, ...s.b, s.start, s.span, s.wide, s.from, s.bend, s.lift, s.top, 0]));
    const bursts = table([...BURSTS, ...PYRES].map((b) => [b.x, b.z, b.side, b.time, b.size, 0, 0, 0]));
    const noise = noiseBoard();
    const map = chartBoard();
    this.boards = [noise, shots, bursts, map];
    this.uniforms = {
      uTime: { value: 0 }, uClock: { value: 0 }, uSky: { value: 200 }, uBoom: { value: 0 }, uGold: { value: 0 }, uWhite: { value: 0 }, uShow: { value: 0 }, uPull: { value: 0 },
      uRise: { value: 0 }, uFloat: { value: 0 }, uShade: { value: 9999 }, uPx: { value: 600 }, uEye: { value: this.eye }, uHeart: { value: this.heart }, uScreen: { value: this.screen }, uBlast: { value: this.blasts },
      uHigh: { value: 9999 }, uAway: { value: 1 }, uOpen: { value: 1 }, uCity: { value: 0 }, uVeil: { value: 0 }, uLift: { value: 90 }, uSun: { value: this.sun }, uFoot: { value: this.foot }, uCore: { value: this.core }, uTurn: { value: this.turn },
      uChart: { value: map }, uNoise: { value: noise }, uShots: { value: shots }, uBursts: { value: bursts },
      uFires: { value: FIRES.map((f) => new Vector3(...f)) },
      uJets: { value: JETS.flatMap((j) => [new Vector4(...j.at, j.start), new Vector4(...j.go, j.span), new Vector4(...j.curve, j.size)]) },
    };
    this.scene.add(this.world);
    this.town(small);
    this.roof(small);
    this.fall(small);
    this.war(small);
    this.crash(small);
    // 셰이더를 미리 모두 준비한다 — 끝날 때까지는 그리지 않는다
    void this.renderer.compileAsync(this.scene, this.camera).catch(() => {}).then(() => { this.ready = true; });
  }

  private paint(vertexShader: string, fragmentShader: string, more: Partial<ConstructorParameters<typeof ShaderMaterial>[0]> = {}, side = 0) {
    return new ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { ...this.uniforms, uSide: { value: side } }, ...more, defines: { PEAKS: this.small ? 4 : 6, PUFFS: this.small ? 4 : 5, ...more?.defines },
    });
  }

  private put(geometry: BufferGeometry, material: ShaderMaterial, order = 0) {
    const m = new Mesh(geometry, material);
    m.frustumCulled = false;
    m.renderOrder = order;
    this.world.add(m);
    return m;
  }

  /** 같은 모양을 여러 개 — 이름마다 하나씩 딸린 값 */
  private many(base: BufferGeometry, own: Record<string, [Float32Array, number]>) {
    const g = new InstancedBufferGeometry();
    g.index = base.index;
    Object.entries(base.attributes).forEach(([name, a]) => g.setAttribute(name, a));
    Object.entries(own).forEach(([name, [data, size]]) => {
      g.setAttribute(name, new InstancedBufferAttribute(data, size));
      g.instanceCount = data.length / size;
    });
    return g;
  }

  /** 두 서울 — 같은 도시를 한 번은 발아래에, 한 번은 거꾸로 */
  private town(small: boolean) {
    this.put(new SphereGeometry(2200, 32, 16), this.paint(skyVertex, skyFragment, { side: BackSide, depthWrite: false }, 1), 6);
    this.veil = this.put(new SphereGeometry(1, 72, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), this.paint(veilVertex, veilFragment, { side: DoubleSide, transparent: true, depthWrite: false }, 1), 6.3);
    [0, 1].forEach((side) => {
      const soil = this.paint(groundVertex, groundFragment, {}, side);
      lands(!side, small).forEach((g) => { const m = this.put(g, soil, 2); if (side) this.upper.push(m); });
    });

    const { both, above, below } = buildCity(dice(20261228), small);
    const body = loft(small ? 16 : 28, small ? 36 : 64);
    const bases = {
      box: new BoxGeometry(1, 1, 1),
      round: new CylinderGeometry(0.5, 0.5, 1, small ? 10 : 18).rotateX(Math.PI / 2),
      loft: shape(body.position, body.index, { normal: [body.normal, 3], uv: [body.uv, 2] }),
    };
    const kinds = { box: {}, round: { ROUND: '' }, loft: { LOFT: '' } };
    const skins = (['box', 'round', 'loft'] as const).map((k) => [0, 1].map((side) => this.paint(houseVertex, houseFragment, { defines: kinds[k] }, side)));
    const pack = (parts: Part[], base: BufferGeometry) => this.many(base, {
      aAt: [Float32Array.from(parts.flatMap((p) => p.at)), 3],
      aSeed: [Float32Array.from(parts.flatMap((p) => [...p.size, p.rand])), 4],
      aForm: [Float32Array.from(parts.flatMap((p) => [...p.top, p.skin + (p.turn / Math.PI) * 0.999, p.foot])), 4],
    });
    // 네모난 덩어리는 구역으로 나눠, 보이지 않는 구역은 그리지 않는다
    const CELL = 260;
    ([[both, [0, 1]], [above, [1]], [below, [0]]] as const).forEach(([parts, sides]) => {
      const cells = new Map<string, Part[]>();
      parts.forEach((p) => {
        const key = p.shape === 'box' ? `${Math.round(p.at[0] / CELL)},${Math.round(p.at[1] / CELL)}` : p.shape;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push(p);
      });
      cells.forEach((own) => {
        const kind = own[0].shape;
        sides.forEach((side) => {
          const g = pack(own, bases[kind]);
          const m = this.put(g, skins[(['box', 'round', 'loft'] as const).indexOf(kind)][side], 1);
          if (side) this.upper.push(m);
          if (kind !== 'box') return;
          const u = Math.round(own[0].at[0] / CELL) * CELL;
          const v = Math.round(own[0].at[1] / CELL) * CELL;
          // 머리 위 도시는 오르내리므로 그만큼 넉넉하게
          g.boundingSphere = side ? new Sphere(new Vector3(-u, 140, -v), 245) : new Sphere(new Vector3(u, LAND + 40, -v), 215);
          if (side) this.cells.push(m);
          m.frustumCulled = true;
        });
      });
    });
  }

  /** 관람객이 선 기와지붕과 둘레의 한옥 마을 */
  private roof(small: boolean) {
    const rand = dice(3);
    const { eave, ridge: back, side: edge } = ROOF;
    const rows: { at: number[]; seed: number[] }[] = [{ at: [], seed: [] }, { at: [], seed: [] }];
    const slope = (x: number, z: number) => Math.atan((roofAt(x, z + 0.1) - roofAt(x, z - 0.1)) / 0.2);
    const GAP = 0.3;
    const RUN = 0.32;
    for (let i = 0; i * GAP <= edge * 2; i += 1) {
      for (let j = 0; j * RUN < back - eave; j += 1) {
        const z = eave + 0.12 + j * RUN;
        [0, 1].forEach((kind) => {
          const x = -edge + (i + (kind ? 0 : 0.5)) * GAP;
          rows[kind].at.push(x + (rand() - 0.5) * 0.012, roofAt(x, z) + (kind ? 0.035 : 0.01), z + (rand() - 0.5) * 0.02);
          rows[kind].seed.push(slope(x, z) - 0.045, rand(), kind, rand());
        });
      }
    }
    // 내림마루 위에 한 줄
    [-1, 1].forEach((k) => {
      for (let j = 0; j * RUN < back - eave - 0.4; j += 1) {
        const z = eave + 0.4 + j * RUN;
        rows[1].at.push(k * (edge - 0.55), roofAt(edge - 0.55, z) + 0.5, z);
        rows[1].seed.push(slope(edge - 0.55, z) - 0.03, rand(), 1, rand());
      }
    });
    const clay = this.paint(tileVertex, tileFragment, { side: DoubleSide });
    rows.forEach((r, kind) => this.put(this.many(tile(!!kind, small ? 5 : kind ? 9 : 6), {
      aAt: [Float32Array.from(r.at), 3], aSeed: [Float32Array.from(r.seed), 4],
    }), clay));

    const stone = this.paint(plainVertex, ridgeFragment, { side: DoubleSide });
    this.put(sheet(24, 24, (s, t) => {
      const x = (s * 2 - 1) * edge;
      const z = eave + t * (back - eave);
      return [x, roofAt(x, z) - 0.06, z];
    }), stone);
    // 용마루와 그 너머, 내림마루
    const steps = Array.from({ length: 41 }, (_, i) => i / 40);
    this.put(ridge(steps.map((s) => new Vector3((s * 2 - 1) * (edge + 0.2), roofAt(0, back) - 0.05, back + 0.1)), new Vector3(0, 0, 1), 0.52,
      (k) => 0.78 + 0.34 * Math.abs(k * 2 - 1) ** 4), stone);
    this.put(sheet(2, 2, (s, t) => [(s * 2 - 1) * edge, roofAt(0, back) - 0.1 - t * 4.4, back + t * 11]), stone);
    [-1, 1].forEach((k) => {
      const x = k * (edge - 0.55);
      this.put(ridge(steps.map((s) => new Vector3(x, roofAt(x, eave + 0.25 + s * (back - eave - 0.3)) - 0.03, eave + 0.25 + s * (back - eave - 0.3))), new Vector3(1, 0, 0), 0.4, () => 0.5), stone);
      // 마루 끝을 막은 망와
      const end = new CylinderGeometry(0.25, 0.23, 0.07, 20, 1).rotateX(Math.PI / 2);
      end.translate(x, roofAt(x, eave + 0.2) + 0.3, eave + 0.22);
      this.put(end, stone);
    });

    // 언덕을 따라 앉은 한옥들 — 앞으로는 도시로 내려가고 뒤로는 산으로 오른다
    const at: number[] = [];
    const seed: number[] = [];
    const luck: number[] = [];
    for (let v = 15; v > -78; v -= 8.6) {
      const row = Math.abs(v);
      for (let u = -92; u <= 92; u += 11.4) {
        const x = u + (rand() - 0.5) * 4 + (Math.round(row / 8.6) % 2) * 5;
        const z = v + (rand() - 0.5) * 2.4;
        const ground = LAND + knoll(x, -z);
        // 관람객의 집 자리와, 언덕이 끝난 자리는 비운다
        if ((Math.abs(x) < 21 && z > -15 && z < 24) || knoll(x, -z) < 5 || rand() < 0.1) continue;
        const turn = (rand() < 0.3 ? Math.PI / 2 : 0) + (rand() - 0.5) * 0.24;
        at.push(x, ground + 2.7, z);
        seed.push(7.4 + 2.6 * rand(), 1.8 + 0.5 * rand(), 5 + rand(), turn);
        luck.push(rand());
      }
    }
    for (let z = 32; z < 120; z += 9.5) {
      for (let x = -90; x <= 90; x += 12.5) {
        if (rand() < 0.35) continue;
        const px = x + (rand() - 0.5) * 6;
        at.push(px, LAND + knoll(px, -z) + 2.7, z + (rand() - 0.5) * 3);
        seed.push(8 + 3 * rand(), 2 + 0.5 * rand(), 5.6 + 1.2 * rand(), (rand() - 0.5) * 0.5);
        luck.push(rand());
      }
    }
    this.put(this.many(hanok(), {
      aAt: [Float32Array.from(at), 3], aSeed: [Float32Array.from(seed), 4], aRand: [Float32Array.from(luck), 1],
    }), this.paint(hanokVertex, hanokFragment, { side: DoubleSide }));

    const glow = { transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true };
    const card = new PlaneGeometry(1, 1);
    const sparks: number[] = [];
    const lots: number[] = [];
    for (let i = 0; i < (small ? 130 : 300); i += 1) {
      // 셋 중 하나는 불꽃에서, 나머지는 바람에 실려 온다
      const fire = FIRES[i % FIRES.length];
      const near = i % 3 === 0;
      const x = near ? fire[0] + (rand() - 0.5) * 0.8 : (rand() * 2 - 1) * 15;
      const z = near ? fire[1] + (rand() - 0.5) * 0.6 : 9 - rand() * 26;
      sparks.push(x, near ? roofAt(x, z) + 0.2 : -3 + rand() * 4, z);
      lots.push(0.008 + 0.014 * rand() ** 2, rand(), rand(), rand());
    }
    this.put(this.many(card, { aAt: [Float32Array.from(sparks), 3], aSeed: [Float32Array.from(lots), 4] }), this.paint(emberVertex, emberFragment, glow), 11);
    const tongues = FIRES.flatMap(([x, z, power]) => Array.from({ length: 8 }, (_, i) => {
      const px = x + (i - 3.5) * 0.055 * power + (rand() - 0.5) * 0.06;
      const pz = z + (rand() - 0.5) * 0.3;
      return { at: [px, roofAt(px, pz) + 0.02, pz], seed: [(0.26 + 0.3 * rand()) * power * (1.5 - 0.22 * Math.abs(i - 3.5)), rand(), 0, 0] };
    }));
    this.put(this.many(card, {
      aAt: [Float32Array.from(tongues.flatMap((t) => t.at)), 3], aSeed: [Float32Array.from(tongues.flatMap((t) => t.seed)), 4],
    }), this.paint(flameVertex, flameFragment, glow), 10);
  }

  /** 또 하나의 지구에서 떨어지는 것 — 타서 스러지는 조각과 지붕 위의 재 */
  private fall(small: boolean) {
    const rand = dice(29);
    const strand = sheet(20, 1, (s, t) => [s, t * 2 - 1, 0]);
    strand.deleteAttribute('normal');
    this.put(this.many(strand, {
      aFrom: [Float32Array.from(SHARDS.flatMap((s) => s.from)), 3], aTo: [Float32Array.from(SHARDS.flatMap((s) => s.to)), 3],
      aSeed: [Float32Array.from(SHARDS.flatMap((s) => [s.start, s.span, s.size, s.rand])), 4],
    }), this.paint(shardVertex, shardFragment, { transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, side: DoubleSide }), 6.6);
    const flakes = Array.from({ length: small ? 150 : 380 }, () => [(rand() * 2 - 1) * 15, rand() * 17, 8 - rand() * 27]);
    this.put(this.many(new PlaneGeometry(1, 1), {
      aAt: [Float32Array.from(flakes.flat()), 3], aSeed: [Float32Array.from({ length: flakes.length * 4 }, rand), 4],
    }), this.paint(ashVertex, ashFragment, { transparent: true, depthWrite: false }), 11.5);
    // 새 — 가는 몸통과 두 마디의 날개, 앞이 +z
    const wing = (k: number) => [[k * 0.05, 0, 0.16], [k * 0.05, 0, -0.1], [k * 0.42, 0, 0.22], [k * 0.42, 0, -0.04], [k * 0.74, 0, 0.12], [k * 0.7, 0, -0.06], [k, 0, -0.12]];
    const bird = shape([...wing(-1), ...wing(1), [0, 0.02, 0.44], [-0.055, 0, 0.1], [0.055, 0, 0.1], [0, 0, -0.3], [-0.09, 0, -0.48], [0.09, 0, -0.48]].flat(),
      [...[0, 7].flatMap((o) => [0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5, 4, 6, 5].map((i) => i + o)), 14, 15, 16, 15, 17, 16, 17, 18, 19]);
    this.put(this.many(bird, {
      aSeed: [Float32Array.from(Array.from({ length: 90 }, (_, i) => [i % 2, rand(), rand() * 2 - 1, rand()]).flat()), 4],
    }), this.paint(birdVertex, birdFragment, { side: DoubleSide }), 3);
  }

  /** 두 도시가 주고받는 로켓, 폭발, 연기, 전투기 */
  private war(small: boolean) {
    const from = this.world.children.length;
    const rand = dice(77);
    const card = new PlaneGeometry(1, 1);
    const cloud = { transparent: true, depthWrite: false };
    const glow = { ...cloud, blending: AdditiveBlending, premultipliedAlpha: true };
    const smoke = (kind: string, seeds: number[][], order: number) => this.put(
      this.many(card, { aSeed: [Float32Array.from(seeds.flat()), 4] }),
      this.paint(smokeVertex, smokeFragment, { ...cloud, defines: { [kind]: '', OCTAVES: small ? 3 : 4 } }), order,
    );
    const each = (count: number, make: (k: number) => number[]) => Array.from({ length: count }, (_, k) => make(k));

    smoke('SMOG', each(small ? 9 : 17, (k) => [0, (k + rand()) / (small ? 9 : 17), rand(), rand()]), 7);
    smoke('PYRE', PYRES.flatMap((_, i) => each(small ? 9 : 16, (k) => [BURSTS.length + i, k / (small ? 9 : 16), rand(), rand()])), 7.2);
    smoke('TRAIL', SHOTS.flatMap((s, i) => {
      if (!s.wide) return [];
      // 높이 솟는 로켓은 길이 길다 — 그만큼 더 촘촘히
      const count = Math.round((s.wide > 8.8 ? 96 : 92) * (small ? 0.6 : 1) * Math.max(1, Math.min(1.6, s.top / 420)));
      return each(count, (k) => [i, ((k + rand()) / count) ** 1.25, rand(), rand()]);
    }), 7.4);
    smoke('BLAST', BURSTS.flatMap((_, i) => each(small ? 7 : 13, () => [i, rand(), rand(), rand()])), 7.6);

    const strand = (columns: number, z = 0) => {
      const g = sheet(columns, 1, (s, t) => [s, t * 2 - 1, z]);
      g.deleteAttribute('normal');
      return g;
    };
    const thread = { ...cloud, side: DoubleSide };
    const all = (count: number) => Float32Array.from({ length: count }, (_, i) => i);
    this.put(this.many(strand(small ? 26 : 44), { aSeed: [all(SHOTS.length), 1] }), this.paint(threadVertex, threadFragment, thread), 7.1);
    [-1, 1].forEach((k) => this.put(this.many(strand(18, k), { aSeed: [all(JETS.length), 1] }),
      this.paint(threadVertex, threadFragment, { ...thread, defines: { JET: JETS.length } }), 7.3));
    this.put(this.many(jet(), { aSeed: [all(JETS.length), 1] }), this.paint(jetVertex, jetFragment, { side: DoubleSide, defines: { JET: JETS.length } }));

    const flare = (kind: string, count: number) => this.put(this.many(card, { aSeed: [all(count), 1] }),
      this.paint(flareVertex, flareFragment, { ...glow, side: DoubleSide, defines: { [kind]: '' } }), 9);
    flare('HEAD', SHOTS.length);
    flare('FLASH', BURSTS.length);

    // 뜯겨 떠오르는 건물 조각
    const chunks = each(small ? 60 : 150, (k) => {
      const wide = 60 + 330 * rand();
      const f = (rand() - 0.5) * 2.3;
      const size = 1.6 + 6 * rand() ** 2.2;
      return [Math.sin(f) * wide, k % 2, -Math.cos(f) * wide - 24, size, size * (0.6 + 1.3 * rand()), size * (0.5 + 0.6 * rand()), rand()];
    });
    this.put(this.many(new BoxGeometry(1, 1, 1), {
      aAt: [Float32Array.from(chunks.flatMap((c) => c.slice(0, 3))), 3], aSeed: [Float32Array.from(chunks.flatMap((c) => c.slice(3))), 4],
    }), this.paint(chunkVertex, chunkFragment, { side: DoubleSide }));
    this.fight.push(...(this.world.children.slice(from) as Mesh[]));
  }

  /** 충돌 — 위아래에서 솟아 만나는 버섯구름, 빛의 고리, 도시를 덮는 금빛 구름바다 */
  private crash(small: boolean) {
    const soft = { transparent: true, side: DoubleSide };
    const glow = { ...soft, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true };
    const net = (columns: number, rows: number) => sheet(columns, rows, (s, t) => [s, t, 0]);
    const sea = net(small ? 120 : 220, small ? 70 : 130);
    const stem = net(small ? 84 : 200, small ? 70 : 150);
    [0, 1].forEach((side) => {
      this.after.push(
        this.put(sea, this.paint(cloudVertex, cloudFragment, soft, side), 8),
        this.put(stem, this.paint(cloudVertex, cloudFragment, { ...soft, defines: { STEM: '' } }, side), 8.1),
      );
    });
    // 겉에 붙는 솜 — 그물의 딱딱한 가장자리를 풀어 준다. 0·1 버섯구름, 2·3 구름바다
    const rand = dice(19);
    const kinds = [0, 1, 2, 2, 3, 2, 2];
    const tufts = Array.from({ length: small ? 420 : 1120 }, (_, k) => {
      const kind = kinds[k % kinds.length];
      return [kind, kind < 2 ? 0.1 + 0.9 * rand() : rand(), rand(), rand()];
    });
    this.after.push(this.put(this.many(new PlaneGeometry(1, 1), { aSeed: [Float32Array.from(tufts.flat()), 4] }),
      this.paint(smokeVertex, smokeFragment, { transparent: true, depthWrite: false, defines: { CLOUD: '', OCTAVES: small ? 3 : 4 } }), 8.2));
    this.after.push(
      this.put(net(120, 12), this.paint(ringVertex, ringFragment, { ...glow, defines: { FLAT: '' } }), 8.4),
      this.put(net(120, 2), this.paint(ringVertex, ringFragment, glow), 8.5),
      this.put(new PlaneGeometry(1, 1), this.paint(heartVertex, heartFragment, { ...glow, depthTest: false }), 9.5),
    );
  }

  touch() { /* 마른 지붕이라 물결이 없다 */ }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 84 : 70;
    this.camera.updateProjectionMatrix();
    this.renderer.getDrawingBufferSize(this.screen);
    this.lens((height * ratio * this.scale) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
  }

  /** 멀리 있는 줄과 불꽃이 점보다 가늘어지지 않게 */
  lens(px: number) {
    this.uniforms.uPx.value = px;
  }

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
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // 여러 번 드나들어도 브라우저의 그래픽 자리를 차지하지 않게
  }

  /** pull = 올려다보는 정도 0~1, shake = 땅울림에 지붕이 떨린 만큼(m) */
  draw(at: { x: number; z: number }, time: number, dt: number, now: Moment, pull: number, shake: number, show = true) {
    // 셰이더가 다 준비될 때까지는 그리지 않는다 — 먼저 그리면 그 자리에서 화면이 멈춘다
    if (!this.ready) return;
    const u = this.uniforms;
    u.uShow.value = Math.min(1, u.uShow.value + dt / 1.6);
    u.uRise.value += dt * (1 + 2.6 * pull + 1.6 * now.drift);
    u.uFloat.value += dt * (floatAt(now.clock) + 1.1 * pull);
    if (!show) return;
    const worn = this.renderer.xr.isPresenting;
    const foot = worn ? at : this.camera.position;
    // 헤드셋에서는 발밑을 흔들지 않는다
    const lift = roofAt(foot.x, foot.z) - (worn ? 0 : shake);
    this.world.position.y = -lift;
    this.eye.set(foot.x, lift + (worn ? 1.6 : this.camera.position.y), foot.z);
    if (worn) this.screen.set(0, 0);
    u.uTime.value = time;
    u.uClock.value = now.clock;
    u.uSky.value = now.sky;
    u.uBoom.value = now.boom;
    u.uGold.value = now.gold;
    u.uWhite.value = now.white;
    u.uPull.value = pull;
    const pose = poseAt(now.clock);
    this.foot.set(...pose.foot);
    this.core.set(...pose.core);
    const [a, b, c] = pose.turn;
    this.turn.set(a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]);
    u.uHigh.value = this.eye.distanceTo(this.core) - GLOBE;
    u.uAway.value = pose.away;
    u.uOpen.value = pose.open;
    u.uCity.value = pose.city;
    u.uVeil.value = pose.veil;
    u.uLift.value = pose.lift;
    u.uShade.value = pose.shade;
    this.sun.set(...pose.sun);
    // 셰이더는 처음 그릴 때 한 번 더 준비된다 — 첫 장면에서는 나중에 나올 것까지 모두 한 번 그려 둔다
    this.veil!.visible = pose.height > 540 || !this.warm;
    this.upper.forEach((m) => { m.visible = pose.city > 0 || !this.warm; });
    this.cells.forEach((m) => { m.frustumCulled = now.clock > 30; });
    this.fight.forEach((m) => { m.visible = now.clock > 5 || !this.warm; });
    this.heart.y = (LAND + now.sky) / 2;
    lights(now.clock, now.sky).forEach((l, i) => this.blasts[i].set(l.x, l.y, l.z, l.power));
    // 충돌에 쓸 것은 부딪히기 전엔 화면에 안 나타난다(uBoom 0). 첫 장면에서 한 번 그려 두면 부딪히는 순간에 멈칫하지 않는다
    this.after.forEach((m) => { m.visible = now.boom > 0 || !this.warm; });
    this.renderer.render(this.scene, this.camera);
    this.warm = true;
  }
}

