import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CircleGeometry, ClampToEdgeWrapping, CylinderGeometry, DoubleSide, HalfFloatType, LinearFilter,
  LinearMipmapLinearFilter, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Points, RGBAFormat, SRGBColorSpace, Scene, ShaderMaterial,
  TextureLoader, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type Texture,
} from 'three';
import { quadVertex, waterFragment, worldVertex } from '../spring/shaders';
import type { Light } from './cycle';
import { ceilFragment, fleckFragment, fleckVertex, floorFragment, wallFragment } from './shaders';
import { ROOM_H, ROOM_R } from './walk';

const HITS = 8;
const STEP = 1 / 60;
/** 그림 여섯 점 — 세 점씩 이어 붙인 띠 두 장 */
const STRIPS = ['/exhibitions/monet/day-a.jpg', '/exhibitions/monet/day-b.jpg'];

export class Room {
  readonly camera = new PerspectiveCamera(66, 1, 0.05, 60);
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  private readonly water: [WebGLRenderTarget, WebGLRenderTarget];
  private readonly waterScene = new Scene();
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly strips: Texture[];
  private readonly shared = {
    uTime: { value: 0 }, uSun: { value: 0 }, uDay: { value: 1 }, uShow: { value: 0 }, uTint: { value: new Vector3(1, 1, 1) },
    uR: { value: ROOM_R }, uH: { value: ROOM_H }, uPixel: { value: 1 },
    uWater: { value: null as Texture | null }, uDayA: { value: null as Texture | null }, uDayB: { value: null as Texture | null },
  };
  private readonly step: ShaderMaterial;
  private readonly waiting: Vector4[] = [];
  private loaded = 0;
  private owed = 0;
  private scale = 1;

  constructor(canvas: HTMLCanvasElement, small: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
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
    this.build(small ? 1400 : 3200);
  }

  private build(flecks: number) {
    const u = this.shared;
    const face = (fragmentShader: string, side: typeof BackSide | typeof DoubleSide) =>
      new ShaderMaterial({ vertexShader: worldVertex, fragmentShader, uniforms: u, side });
    const wall = new Mesh(new CylinderGeometry(ROOM_R, ROOM_R, ROOM_H, 128, 1, true), face(wallFragment, BackSide));
    wall.position.y = ROOM_H / 2;
    const floor = new Mesh(new CircleGeometry(ROOM_R, 128), face(floorFragment, DoubleSide));
    floor.rotation.x = -Math.PI / 2;
    const ceil = new Mesh(new CircleGeometry(ROOM_R, 128), face(ceilFragment, DoubleSide));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = ROOM_H;

    const seeds = new Float32Array(flecks * 4).map(() => Math.random());
    const shape = new BufferGeometry();
    shape.setAttribute('position', new BufferAttribute(new Float32Array(flecks * 3), 3));
    shape.setAttribute('aSeed', new BufferAttribute(seeds, 4));
    const points = (flip: number) => {
      const p = new Points(shape, new ShaderMaterial({
        transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false,
        vertexShader: fleckVertex, fragmentShader: fleckFragment, uniforms: { ...u, uFlip: { value: flip } },
      }));
      p.frustumCulled = false;
      return p;
    };
    const all = [wall, ceil, floor, points(1), points(0)];
    all.forEach((o, i) => { o.renderOrder = i; });
    this.scene.add(...all);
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
    return this.loaded === STRIPS.length;
  }

  close() {
    this.scene.traverse((o) => {
      if (o instanceof Mesh || o instanceof Points) {
        o.geometry.dispose();
        (o.material as ShaderMaterial).dispose();
      }
    });
    this.step.dispose();
    this.water.forEach((w) => w.dispose());
    this.strips.forEach((t) => t.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // 여러 번 드나들어도 브라우저의 그래픽 자리를 차지하지 않게
  }

  private flow() {
    const hits = this.step.uniforms.uHits.value as Vector4[];
    for (const h of hits) h.copy(this.waiting.shift() ?? h.set(0, 0, 1, 0));
    this.step.uniforms.uPrev.value = this.water[0].texture;
    // 헤드셋을 쓴 동안에도 물결 계산은 두 눈 화면이 아니라 제 그림판에 그린다
    const screen = this.renderer.getRenderTarget();
    const worn = this.renderer.xr.enabled;
    this.renderer.xr.enabled = false;
    this.renderer.setRenderTarget(this.water[1]);
    this.renderer.render(this.waterScene, this.flat);
    this.renderer.setRenderTarget(screen);
    this.renderer.xr.enabled = worn;
    this.water.reverse();
  }

  draw(time: number, dt: number, light: Light, show = true) {
    this.owed = Math.min(this.owed + dt, STEP * 3);
    while (this.owed >= STEP) {
      this.flow();
      this.owed -= STEP;
    }
    // 그림을 다 받으면 천천히 밝아진다
    if (this.ready) this.shared.uShow.value = Math.min(1, this.shared.uShow.value + dt / 1.4);
    if (!show) return;
    this.shared.uTime.value = time;
    this.shared.uSun.value = light.sun;
    this.shared.uDay.value = light.day;
    this.shared.uTint.value.set(...light.tint);
    this.shared.uWater.value = this.water[0].texture;
    this.renderer.render(this.scene, this.camera);
  }
}
