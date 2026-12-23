import {
  AmbientLight, BoxGeometry, Color, FogExp2, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PerspectiveCamera, PlaneGeometry,
  RectAreaLight, RectAreaLightNode, RenderPipeline, SRGBColorSpace, Scene, SpotLight, TextureLoader, WebGPURenderer,
  type Texture,
} from 'three/webgpu';
import type { WebGLRenderer } from 'three';
import {
  color, float, mix, mrt, mx_fractal_noise_float, normalView, output, pass, positionViewDirection, positionWorld, reflector, smoothstep, uniform,
} from 'three/tsl';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import type { Show } from './shows';
import { BACK, HALL_H, HALL_W, HANG, HANG_END, hallLength, placeOf, sizeOf } from './walk';

/** 멀리 갈수록 어둠에 잠기는 정도 */
const DENSE = 0.03;
/** 천장의 긴 빛 */
const STRIP = 0.14;

export interface NextOptions {
  /** 새 그래픽(WebGPU) 대신 예전 그래픽(WebGL2)으로 그린다 — 비교·확인용 */
  forceWebGL?: boolean;
  /** 후처리(접촉 그림자·빛 번짐)를 끈다 — 비교·확인용 */
  plain?: boolean;
}

interface Lit {
  material: MeshBasicNodeMaterial;
  ready: boolean;
  level: number;
}

const srgb = (r: number, g: number, b: number, k = 1) => new Color().setRGB(Math.min(1, r * k), Math.min(1, g * k), Math.min(1, b * k), SRGBColorSpace);

/**
 * 긴 전시실, 새 그리기(시험) — three.js의 새 렌더러(WebGPU, 못 쓰는 브라우저는 WebGL2)로 그린다.
 * 예전 방(room.ts)이 벽의 빛을 식으로 그려 넣었다면, 여기서는 진짜 조명이 벽·액자·바닥을 비추고 그림자를 만든다.
 * 그림은 빛을 받지 않고 원작 그대로 보인다.
 */
export class HallNext {
  readonly camera = new PerspectiveCamera(68, 1, 0.05, 80);
  /** 걷기 공통 코드가 쓰는 것(그리기 고리·xr)은 새 렌더러에도 같은 이름으로 있다 */
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** 지금 어느 그래픽으로 그리는지 — 준비 전에는 빈 글자 */
  backend = '';
  private readonly gpu: WebGPURenderer;
  private readonly pipeline: RenderPipeline;
  private readonly fade = uniform(0);
  private readonly lit: Lit[] = [];
  private readonly textures: Texture[] = [];
  private scale = 1;
  private ready = false;
  private closed = false;

  constructor(canvas: HTMLCanvasElement, small: boolean, private readonly show: Show, private readonly options: NextOptions = {}) {
    this.gpu = new WebGPURenderer({ canvas, forceWebGL: !!options.forceWebGL, powerPreference: 'high-performance' });
    this.gpu.shadowMap.enabled = true;
    this.renderer = this.gpu as unknown as WebGLRenderer;
    RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());

    const sides = show.pieces.length - 1;
    const fog = new Color().setRGB(...show.fog, SRGBColorSpace);
    this.scene.background = fog;
    this.scene.fog = new FogExp2(fog, DENSE);
    this.build(sides, small);
    this.light(sides, small);
    this.hang(sides);
    this.pipeline = this.compose(small);

    this.gpu.init().then(() => {
      if (this.closed) return;
      this.backend = (this.gpu.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
      this.ready = true;
    }).catch(() => { /* 준비에 실패하면 어두운 채로 둔다 — 화면 틀이 방을 닫는다 */ });
  }

  /** 벽·천장·바닥 */
  private build(sides: number, small: boolean) {
    const { show } = this;
    const length = hallLength(sides);
    const long = length + BACK;
    const mid = (BACK - length) / 2;
    const glow = new Color().setRGB(...show.glow, SRGBColorSpace);

    // 벽 — 칠한 벽의 고르지 않은 결
    const grain = mx_fractal_noise_float(positionWorld.mul(5.5), 3).mul(0.14).add(1);
    const paint = new MeshStandardNodeMaterial({ roughness: 0.9 });
    paint.colorNode = color(srgb(...show.wall, 3.6)).mul(grain);
    const wall = (w: number, x: number, z: number, turn: number) => {
      const m = new Mesh(new PlaneGeometry(w, HALL_H), paint);
      m.position.set(x, HALL_H / 2, z);
      m.rotation.y = turn;
      m.receiveShadow = true;
      return m;
    };
    const ceiling = new Mesh(new PlaneGeometry(HALL_W, long), new MeshStandardNodeMaterial({ color: srgb(...show.wall, 1.2), roughness: 1 }));
    ceiling.position.set(0, HALL_H, mid);
    ceiling.rotation.x = Math.PI / 2;

    // 천장 가운데의 긴 빛과 벽 아래를 따라가는 선 — 화면보다 밝은 값이라 빛이 번진다
    const lamp = new MeshBasicNodeMaterial({ color: glow.clone().multiplyScalar(3), fog: false });
    const strip = new Mesh(new BoxGeometry(STRIP, 0.02, long - 1.2), lamp);
    strip.position.set(0, HALL_H - 0.011, mid);
    const line = new MeshBasicNodeMaterial({ color: glow.clone().multiplyScalar(0.7) });
    const foot = (side: number) => {
      const m = new Mesh(new BoxGeometry(0.012, 0.02, long), line);
      m.position.set(side * (HALL_W / 2 - 0.006), 0.01, mid);
      return m;
    };

    // 바닥 — 반들반들한 돌. 방을 거울처럼 한 번 더 그려 비추고, 비스듬히 볼수록 또렷하다
    const tile = positionWorld.xz.div(1.4).add(0.5).fract().sub(0.5).abs().mul(1.4);
    const joint = smoothstep(0.014, 0.004, tile.x.min(tile.y));
    const mirror = reflector({ resolutionScale: small ? 0.5 : 0.75, generateMipmaps: true });
    mirror.target.rotateX(-Math.PI / 2);
    const graze = float(1).sub(normalView.dot(positionViewDirection).clamp()).pow(3);
    const stone = new MeshStandardNodeMaterial({ roughness: 0.3 });
    stone.colorNode = mix(color(srgb(...show.wall, 0.9)), color(srgb(0.012, 0.012, 0.014)), joint);
    stone.roughnessNode = mix(float(0.3), float(0.9), joint);
    stone.emissiveNode = mirror.blur(float(0.13)).rgb.mul(mix(float(0.16), float(0.72), graze)).mul(float(1).sub(joint.mul(0.85)));
    const floor = new Mesh(new PlaneGeometry(HALL_W, long), stone);
    floor.position.z = mid;
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;

    this.scene.add(
      wall(long, -HALL_W / 2, mid, Math.PI / 2), wall(long, HALL_W / 2, mid, -Math.PI / 2), wall(HALL_W, 0, -length, 0), wall(HALL_W, 0, BACK, Math.PI),
      ceiling, strip, foot(-1), foot(1), floor, mirror.target,
    );
  }

  /** 조명 — 천장의 긴 빛, 그림마다 위에서 비추는 등 */
  private light(sides: number, small: boolean) {
    const { show } = this;
    const length = hallLength(sides);
    const glow = new Color().setRGB(...show.glow, SRGBColorSpace);
    this.scene.add(new AmbientLight(glow, 0.05));

    const bar = new RectAreaLight(glow, 5, 0.5, length + BACK - 1.2);
    bar.position.set(0, HALL_H - 0.03, (BACK - length) / 2);
    bar.rotation.x = -Math.PI / 2;
    this.scene.add(bar);

    show.pieces.forEach((_, i) => {
      const at = placeOf(i, sides);
      const spot = at.side
        ? new SpotLight(glow, 60, 9, 0.5, 0.8, 2)
        : new SpotLight(glow, 78, 11, 0.62, 0.8, 2);
      if (at.side) {
        spot.position.set(at.x - at.side * 2, HALL_H - 0.12, at.z);
        spot.target.position.set(at.x, HANG - 0.15, at.z);
      } else {
        spot.position.set(0, HALL_H - 0.12, at.z + 3.6);
        spot.target.position.set(0, HANG_END - 0.2, at.z);
      }
      // 액자가 벽에 드리우는 그림자 — 움직이는 것이 없으니 한 번만 만든다
      spot.castShadow = !small;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.camera.near = 0.6;
      spot.shadow.camera.far = 11;
      spot.shadow.bias = -0.0006;
      spot.shadow.radius = 4;
      spot.shadow.autoUpdate = false;
      spot.shadow.needsUpdate = true;
      this.scene.add(spot, spot.target);
    });
  }

  /** 그림을 건다 — 액자, (판화는) 흰 여백, 그림 */
  private hang(sides: number) {
    const { show } = this;
    const loader = new TextureLoader();
    const gilt = show.frame[0] > 0.2; // 금빛 액자는 빛을 받아 반짝인다
    const frame = new MeshStandardNodeMaterial({ color: srgb(...show.frame), roughness: gilt ? 0.42 : 0.5, metalness: gilt ? 0.15 : 0 });
    const mat = new MeshStandardNodeMaterial({ color: srgb(0.8, 0.78, 0.72), roughness: 0.95 });
    show.pieces.forEach((piece, i) => {
      const at = placeOf(i, sides);
      const { w, h } = sizeOf(i, piece.ratio);
      const rim = i === 0 ? 0.07 : show.mat ? 0.03 : 0.085;
      const pad = show.mat ? (i === 0 ? 0.3 : 0.17) : 0;
      const material = new MeshBasicNodeMaterial({ color: 0x000000 });
      const one: Lit = { material, ready: false, level: 0 };
      this.lit.push(one);
      const texture = loader.load(`/exhibitions/${show.folder}/${i}.jpg`, () => { one.ready = true; });
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      material.map = texture;
      this.textures.push(texture);

      const g = new Group();
      const box = new Mesh(new BoxGeometry(w + (pad + rim) * 2, h + (pad + rim) * 2, 0.06), frame);
      box.castShadow = true;
      g.add(box);
      if (pad) {
        const m = new Mesh(new PlaneGeometry(w + pad * 2, h + pad * 2), mat);
        m.position.z = 0.032;
        m.receiveShadow = true;
        g.add(m);
      }
      const picture = new Mesh(new PlaneGeometry(w, h), material);
      picture.position.z = 0.035;
      g.add(picture);
      // 벽에서 조금 띄워 건다
      if (at.side) g.position.set(at.x - at.side * 0.05, HANG, at.z);
      else g.position.set(0, HANG_END, at.z + 0.05);
      g.rotation.y = -at.side * Math.PI / 2;
      this.scene.add(g);
    });
  }

  /** 그린 뒤에 입히는 것 — 구석과 액자 둘레의 접촉 그림자, 밝은 곳의 빛 번짐 */
  private compose(small: boolean) {
    const pipeline = new RenderPipeline(this.gpu);
    // 가장자리는 여러 번 찍어 다듬는다(MSAA) — 시간에 걸쳐 섞는 방식(TRAA)은 그림이 조금 흐려져서 쓰지 않는다
    const scenePass = pass(this.scene, this.camera, { samples: small ? 0 : 4 });
    if (this.options.plain) {
      pipeline.outputNode = scenePass.getTextureNode('output').mul(this.fade);
      return pipeline;
    }
    scenePass.setMRT(mrt({ output, normal: normalView }));
    const color = scenePass.getTextureNode('output');
    const shade = ao(scenePass.getTextureNode('depth'), scenePass.getTextureNode('normal'), this.camera);
    shade.resolutionScale = small ? 0.5 : 1;
    shade.radius.value = 0.5;
    const shaded = color.mul(shade.getTextureNode().r);
    pipeline.outputNode = shaded.add(bloom(shaded, 0.28, 0.5, 1)).mul(this.fade);
    return pipeline;
  }

  /** 이 방에는 물이 없다 */
  touch() {}

  /** 점으로 그리는 것이 없다 */
  lens() {}

  resize(width: number, height: number, ratio: number) {
    this.gpu.setPixelRatio(ratio * this.scale);
    this.gpu.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? 82 : 68;
    this.camera.updateProjectionMatrix();
  }

  /** 느린 기기에서는 그리는 크기를 줄인다. 더 줄일 수 없으면 false */
  soften() {
    if (this.scale < 0.55) return false;
    this.scale *= 0.82;
    return true;
  }

  close() {
    this.closed = true;
    this.ready = false;
    const seen = new Set<{ dispose(): void }>();
    this.scene.traverse((o) => {
      if (o instanceof Mesh) {
        seen.add(o.geometry);
        seen.add(o.material as MeshStandardNodeMaterial);
      }
      if (o instanceof SpotLight) o.shadow.dispose();
    });
    seen.forEach((s) => s.dispose());
    this.textures.forEach((t) => t.dispose());
    this.pipeline.dispose();
    this.gpu.dispose();
  }

  draw(_time: number, dt: number, show = true) {
    this.fade.value = Math.min(1, this.fade.value + (this.ready ? dt / 1.2 : 0));
    // 받은 그림부터 천천히 밝아진다
    for (const l of this.lit) {
      if (l.ready && l.level < 1) l.level = Math.min(1, l.level + dt / 1.2);
      l.material.color.setScalar(l.level);
    }
    if (show && this.ready) this.pipeline.render();
  }
}
