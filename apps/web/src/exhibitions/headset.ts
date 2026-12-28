import {
  BackSide, BufferGeometry, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, Plane, Ray, RingGeometry, SphereGeometry, Vector3,
  type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';

/**
 * 헤드셋(WebXR)으로 방에 들어가기 — 두 눈 그리기는 three.js가 맡고, 여기서는 몸의 자리와 이동을 맡는다.
 * 멀미가 덜 나게 걷는 대신 가리킨 바닥으로 옮겨 서고(잠깐 어두워졌다 밝아진다), 스틱으로는 30도씩 돌아본다.
 */
interface Place {
  x: number;
  z: number;
}

export interface Body {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** 눈높이 — 바닥을 모르는 기기에서만 쓴다 */
  eye: number;
  /** 몸이 선 자리와 향한 쪽 */
  feet(): Place & { yaw: number };
  /** 가리킨 바닥에 설 수 있으면 그 자리 */
  canStand(x: number, z: number): Place | null;
  /** 몸을 옮긴다. step이면 발을 디딘 것 */
  land(x: number, z: number, yaw: number, step: boolean): void;
  /** 한 눈 화면의 초점 거리(화면 점 단위) */
  lens(px: number): void;
  /** 컨트롤러 옆 단추를 쥐고 놓을 때 */
  hold(on: boolean): void;
  /** 헤드셋에서 나왔을 때 */
  over(): void;
}

/** 이 브라우저에서 헤드셋으로 볼 수 있는지 */
export async function headsetReady(): Promise<boolean> {
  try {
    return !!(await navigator.xr?.isSessionSupported('immersive-vr'));
  } catch {
    return false;
  }
}

const REACH = 14;
const TURN = Math.PI / 6;
const DARK = 0.1;
const LIGHT = 0.2;

interface Hand {
  space: Group;
  beam: Line<BufferGeometry, LineBasicMaterial>;
  mark: Mesh<RingGeometry, MeshBasicMaterial>;
  aim: Place | null;
}

export class Headset {
  active = false;
  private session: XRSession | null = null;
  private readonly rig = new Group();
  private readonly veil: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly hands: Hand[] = [];
  private readonly ground = new Plane(new Vector3(0, 1, 0), 0);
  private readonly ray = new Ray();
  private readonly at = new Vector3();
  private readonly dir = new Vector3();
  private lift = 0;
  private jump: { to: Place; t: number; done: boolean } | null = null;
  private turned = false;

  constructor(private readonly body: Body) {
    this.veil = new Mesh(
      new SphereGeometry(0.4, 16, 12),
      new MeshBasicMaterial({ color: 0x000000, side: BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
    );
    this.veil.renderOrder = 1000;
    this.veil.visible = false;
  }

  /** 누른 순간에만 부를 수 있다. 들어가지 못하면 false */
  async enter(): Promise<boolean> {
    if (this.active) return true;
    const { renderer, scene, camera } = this.body;
    try {
      const session = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      const floor = session.enabledFeatures ? session.enabledFeatures.includes('local-floor') : true;
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType(floor ? 'local-floor' : 'local');
      await renderer.xr.setSession(session);
      this.session = session;
      this.lift = floor ? 0 : this.body.eye;
    } catch {
      renderer.xr.enabled = false;
      return false;
    }
    if (!this.hands.length) [0, 1].forEach((i) => this.hands.push(this.hand(i)));
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    camera.add(this.veil);
    this.rig.add(camera, ...this.hands.map((h) => h.space));
    scene.add(this.rig, ...this.hands.map((h) => h.mark));
    this.active = true;
    this.session.addEventListener('end', this.leave);
    return true;
  }

  /** 한 장면 — 몸의 자리를 맞추고, 가리키는 선과 이동을 챙긴다 */
  frame(dt: number) {
    if (!this.active) return;
    const { renderer } = this.body;
    const feet = this.body.feet();
    this.rig.position.set(feet.x, this.lift, feet.z);
    this.rig.rotation.y = feet.yaw;
    this.rig.updateMatrixWorld(true);

    const eye = renderer.xr.getCamera().cameras[0];
    if (eye) this.body.lens((eye.viewport.w * eye.projectionMatrix.elements[5]) / 2);

    for (const h of this.hands) {
      h.aim = null;
      let far = 3;
      if (h.space.visible) {
        this.ray.origin.setFromMatrixPosition(h.space.matrixWorld);
        this.ray.direction.set(0, 0, -1).transformDirection(h.space.matrixWorld);
        const hit = this.ray.intersectPlane(this.ground, this.at);
        const reach = hit ? hit.distanceTo(this.ray.origin) : Infinity;
        if (hit && reach < REACH) {
          far = reach;
          h.aim = this.body.canStand(hit.x, hit.z);
        }
      }
      h.beam.scale.z = far;
      h.beam.material.opacity = h.aim ? 0.55 : 0.18;
      h.mark.visible = !!h.aim;
      if (h.aim) h.mark.position.set(h.aim.x, 0.02, h.aim.z);
    }

    this.turn();
    this.fade(dt);
  }

  /** 머리가 있는 자리와 보는 쪽 — 소리와 작품 안내, 방의 반응이 따라간다 */
  head(): Place & { y: number; yaw: number; pitch: number } {
    const { camera } = this.body;
    this.at.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this.dir);
    return { x: this.at.x, y: this.at.y, z: this.at.z, yaw: Math.atan2(-this.dir.x, -this.dir.z), pitch: Math.asin(Math.max(-1, Math.min(1, this.dir.y))) };
  }

  close() {
    if (this.session) this.session.end().catch(() => {});
    this.veil.geometry.dispose();
    this.veil.material.dispose();
    for (const h of this.hands) {
      h.beam.geometry.dispose();
      h.beam.material.dispose();
      h.mark.geometry.dispose();
      h.mark.material.dispose();
    }
  }

  private hand(index: number): Hand {
    const space = this.body.renderer.xr.getController(index);
    const beam = new Line(
      new BufferGeometry().setFromPoints([new Vector3(), new Vector3(0, 0, -1)]),
      new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2 }),
    );
    space.add(beam);
    const mark = new Mesh(new RingGeometry(0.17, 0.21, 48), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
    mark.rotation.x = -Math.PI / 2;
    mark.visible = false;
    const hand: Hand = { space, beam, mark, aim: null };
    space.addEventListener('select', () => {
      if (this.active && hand.aim && !this.jump) this.jump = { to: hand.aim, t: 0, done: false };
    });
    space.addEventListener('squeezestart', () => this.body.hold(true));
    space.addEventListener('squeezeend', () => this.body.hold(false));
    return hand;
  }

  /** 머리가 선 자리는 그대로 두고 몸만 옮기거나 돌린다 */
  private place(to: Place | null, by: number, step: boolean) {
    const feet = this.body.feet();
    const head = this.head();
    const ox = feet.x - head.x;
    const oz = feet.z - head.z;
    const c = Math.cos(by);
    const s = Math.sin(by);
    const centre = to ?? head;
    this.body.land(centre.x + ox * c + oz * s, centre.z - ox * s + oz * c, feet.yaw + by, step);
  }

  private turn() {
    let push = 0;
    for (const source of this.session?.inputSources ?? []) {
      const axes = source.gamepad?.axes;
      const x = axes ? (axes.length > 2 ? axes[2] : axes[0]) ?? 0 : 0;
      if (Math.abs(x) > Math.abs(push)) push = x;
    }
    if (Math.abs(push) < 0.3) this.turned = false;
    else if (Math.abs(push) > 0.6 && !this.turned) {
      this.turned = true;
      this.place(null, push > 0 ? -TURN : TURN, false);
    }
  }

  private fade(dt: number) {
    const j = this.jump;
    let dark = 0;
    if (j) {
      j.t += dt;
      if (!j.done && j.t >= DARK) {
        j.done = true;
        this.place(j.to, 0, true);
      }
      dark = j.t < DARK ? j.t / DARK : 1 - (j.t - DARK) / LIGHT;
      if (j.t >= DARK + LIGHT) this.jump = null;
    }
    this.veil.material.opacity = Math.max(0, Math.min(1, dark));
    this.veil.visible = dark > 0;
  }

  private readonly leave = () => {
    const { renderer, scene, camera } = this.body;
    this.session?.removeEventListener('end', this.leave);
    this.session = null;
    this.active = false;
    this.jump = null;
    camera.remove(this.veil);
    this.rig.remove(camera);
    scene.remove(this.rig, ...this.hands.map((h) => h.mark));
    renderer.xr.enabled = false;
    this.body.over();
  };
}
