import { Plane, Raycaster, Vector2, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { Headset, headsetReady } from './headset';

/**
 * 걸어서 보는 방의 공통 부분 — 입력(끌기·누르기·방향키), 걷기, 걸음에 따라 흔들리는 눈높이, 자동 관람, 느린 기기 대응, 헤드셋으로 들어가기, 정리.
 * 방마다 다른 것(장면·소리·시간표·걷는 범위)은 World로 받는다.
 */
export interface Spot {
  x: number;
  z: number;
}

/** 선 자리와 보는 방향. 앞 = (−sin yaw, −cos yaw) */
export interface View extends Spot {
  yaw: number;
  pitch: number;
}

/** 관람객이 지금 어떻게 있는지 — 방마다 다른 반응의 재료 */
export interface Sense extends View {
  /** 눈높이 */
  y: number;
  /** 발을 멈춘 지 몇 초인지. 둘러보는 것은 멈춘 것으로 본다 */
  still: number;
  /** 자동 관람이 걷고 있는지 */
  touring: boolean;
}

export interface Visit {
  /** 안내 화면을 닫고 걷기 시작 — 소리는 누른 순간에만 켤 수 있어 여기서 만든다 */
  enter(): void;
  sound(on: boolean): void;
  toggleTour(): void;
  /** 헤드셋(VR)으로 볼 수 있는 브라우저인지 */
  headsetReady(): Promise<boolean>;
  /** 헤드셋으로 들어간다 — 누른 순간에만 부를 수 있다. 못 들어가면 false */
  headset(): Promise<boolean>;
  /** 그리기·입력·소리·그래픽 메모리를 모두 정리한다 */
  close(): void;
}

export interface Stage {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** 물에 닿은 자리 */
  touch(x: number, z: number, size: number, strength: number): void;
  resize(width: number, height: number, ratio: number): void;
  /** 초점 거리(화면 점 단위)에 맞춰 점과 선의 굵기를 정한다 */
  lens(px: number): void;
  /** 느린 기기에서는 그리는 크기를 줄인다. 더 줄일 수 없으면 false */
  soften(): boolean;
  close(): void;
}

export interface Voice {
  on(yes: boolean): void;
  /** 화면이 가려지면 멈춘다 */
  rest(yes: boolean): void;
  close(): void;
  foot(x: number, z: number): void;
}

export interface World<S extends Stage, V extends Voice> {
  /** 화면 낭독기에 읽어 줄 방 설명 */
  label: string;
  /** ?still=1일 때 window에 붙는 이름 */
  debug: string;
  start: { spot: Spot; time: number; pitch: number };
  radius: number;
  eye: number;
  speed: number;
  /** WebGL을 못 쓰면 예외를 던진다 */
  stage(canvas: HTMLCanvasElement, small: boolean): S;
  voice(): V;
  keepInside(x: number, z: number): Spot;
  /** 누른 자리가 걸을 수 있는 바닥인지 — 없으면 radius 안쪽 */
  onFloor?(x: number, z: number): boolean;
  stepTo(from: Spot, to: Spot, max: number): Spot;
  /** 자동 관람 한 걸음 */
  tour(at: View, time: number, dt: number): View;
  /** 손을 뗀 뒤 자동 관람까지 기다리는 시간(초). 정하면 들어설 때도 이만큼 기다린다 — 가만히 서는 것이 관람인 방 */
  idle?: number;
  /** 꾹 누르기 시작하고 놓을 때 — 화면, 스페이스, 헤드셋 옆 단추 */
  hold?(on: boolean): void;
  /** 들어온 뒤 장면마다 frame보다 먼저 불린다 */
  sense?(me: Sense, dt: number): void;
  /** 한 장면 — 방의 시계에 맞춰 그리고 소리를 맞춘다 */
  frame(stage: S, voice: V | null, at: View, time: number, dt: number, show: boolean): void;
}

/** 손을 떼고 이만큼 지나면 자동 관람으로 돌아간다(초) */
const IDLE = 25;
/** 이만큼 누르고 있으면 꾹 누른 것(ms). 그 전에 이만큼 움직이면(화면 점) 둘러보는 것 */
const PRESS = 350;
const SLIP = 10;
/** 한 걸음의 길이(m) — 발소리와 눈높이의 흔들림이 여기에 맞는다 */
const STRIDE = 0.68;
const MOVES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/** host 안에 방을 연다. onTour는 자동 관람이 켜지고 꺼질 때 불린다 */
export function openWalk<S extends Stage, V extends Voice>(host: HTMLElement, onTour: (on: boolean) => void, world: World<S, V>): Visit {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;

  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', world.label);
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;cursor:grab;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none';

  const room = world.stage(canvas, coarse);
  host.appendChild(canvas);
  const ending = new AbortController();
  const { signal } = ending;

  let me: Spot = world.start.spot;
  let yaw = 0;
  let pitch = world.start.pitch;
  let goal: Spot | null = null;
  let time = world.start.time;
  let walked = 0;
  let left = false;
  // 눈은 몸을 조금 늦게 따라가고, 걸을 때 걸음마다 살짝 오르내린다
  let seen: Spot = me;
  let stride = 0;
  let pace = 0;
  const patience = world.idle ?? IDLE;
  let idle = patience;
  let auto = !calm;
  let inside = false;
  let audio: V | null = null;
  let still = 0;
  let stood: Spot = me;
  let held = false;
  const keys = new Set<string>();

  const hold = (on: boolean) => {
    if (!world.hold || held === on || (on && !inside)) return;
    held = on;
    if (on) goal = null;
    world.hold(on);
  };

  const fit = () => {
    // 헤드셋을 쓴 동안에는 그리는 크기를 기기가 정한다
    if (!room.renderer.xr.isPresenting) room.resize(host.clientWidth, host.clientHeight, Math.min(devicePixelRatio, coarse ? 1.5 : 1.75));
  };
  addEventListener('resize', fit, { signal });
  fit();

  const land = (x: number, z: number) => (world.onFloor ? world.onFloor(x, z) : Math.hypot(x, z) < world.radius);
  // 헤드셋에서는 스스로 걷지 않는다 — 몸이 가만히 있는데 풍경이 움직이면 어지럽다
  const vr = new Headset({
    renderer: room.renderer,
    scene: room.scene,
    camera: room.camera,
    eye: world.eye,
    feet: () => ({ ...me, yaw }),
    canStand: (x, z) => (land(x, z) ? world.keepInside(x, z) : null),
    land(x, z, turn, foot) {
      me = { x, z };
      seen = me;
      yaw = turn;
      goal = null;
      if (foot) {
        room.touch(x, z, 0.26, 0.085);
        audio?.foot(x, z);
      }
    },
    lens: (px) => room.lens(px),
    hold,
    over() {
      hold(false);
      pitch = 0;
      seen = me;
      fit();
      tell();
    },
  });

  const touring = () => !vr.active && auto && idle >= patience;
  let shown = touring();
  onTour(shown);
  const tell = () => {
    if (shown === touring()) return;
    shown = touring();
    onTour(shown);
  };

  addEventListener('keydown', (e) => {
    if (inside && MOVES.includes(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) { keys.add(e.code); goal = null; idle = 0; e.preventDefault(); }
  }, { signal });
  addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Space') hold(false);
  }, { signal });
  // 단추에 초점이 있을 때의 스페이스는 그 단추의 것이다
  canvas.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || !world.hold) return;
    hold(true);
    e.preventDefault();
  });
  addEventListener('blur', () => { keys.clear(); hold(false); }, { signal });
  document.addEventListener('visibilitychange', () => {
    audio?.rest(document.hidden);
    if (document.hidden) hold(false);
  }, { signal });

  const ray = new Raycaster();
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  let drag: { id: number; x: number; y: number; far: number; fromX: number; fromY: number; slip: number; pressed: boolean } | null = null;
  let press: ReturnType<typeof setTimeout> | undefined;
  if (world.hold) canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, fromX: e.clientX, fromY: e.clientY, slip: 0, pressed: false };
    if (world.hold) {
      press = setTimeout(() => {
        if (!drag || drag.slip > SLIP) return;
        drag.pressed = true;
        hold(true);
      }, PRESS);
    }
    canvas.setPointerCapture(e.pointerId);
    idle = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.far += Math.abs(dx) + Math.abs(dy);
    drag.slip = Math.max(drag.slip, Math.hypot(e.clientX - drag.fromX, e.clientY - drag.fromY));
    const turn = (coarse ? 1.5 : 1.1) / Math.min(host.clientWidth, host.clientHeight);
    yaw += dx * turn;
    pitch = Math.max(-1.1, Math.min(1.25, pitch + dy * turn));
    idle = 0;
  });
  const release = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    clearTimeout(press);
    if (drag.pressed) hold(false);
    else if (e.type === 'pointerup' && drag.far < 9) {
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), room.camera);
      const hit = ray.ray.intersectPlane(ground, new Vector3());
      // 바닥을 누르면 거기로, 벽을 누르면 그쪽 벽 앞으로
      const onFloor = hit && land(hit.x, hit.z);
      const d = ray.ray.direction;
      goal = onFloor ? world.keepInside(hit.x, hit.z) : world.keepInside(me.x + d.x * 30, me.z + d.z * 30);
      if (onFloor) room.touch(goal.x, goal.z, 0.22, 0.05);
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  function move(dt: number) {
    const before = me;
    const has = (...c: string[]) => (c.some((k) => keys.has(k)) ? 1 : 0);
    const fwd = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown');
    const side = has('KeyD') - has('KeyA');
    yaw += (has('ArrowLeft') - has('ArrowRight')) * 1.3 * dt;
    if (keys.size) idle = 0;
    if (fwd || side) {
      const k = (world.speed * dt) / Math.hypot(fwd, side);
      me = world.keepInside(me.x + (-Math.sin(yaw) * fwd + Math.cos(yaw) * side) * k, me.z + (-Math.cos(yaw) * fwd - Math.sin(yaw) * side) * k);
    } else if (goal) {
      me = world.stepTo(me, goal, world.speed * dt);
      idle = 0;
      if (Math.hypot(me.x - goal.x, me.z - goal.z) < 0.03) goal = null;
    } else if (touring()) {
      const next = world.tour({ ...me, yaw, pitch }, time, dt);
      me = { x: next.x, z: next.z };
      yaw = next.yaw;
      pitch = next.pitch;
    }
    walked += Math.hypot(me.x - before.x, me.z - before.z);
    if (walked > STRIDE) {
      walked = 0;
      left = !left;
      const s = left ? 0.13 : -0.13;
      const x = me.x + Math.cos(yaw) * s;
      const z = me.z - Math.sin(yaw) * s;
      room.touch(x, z, 0.26, 0.085);
      audio?.foot(x, z);
    }
  }

  function step(dt: number, show = true) {
    time += dt;
    idle += dt;
    if (held) idle = 0;
    if (inside) move(dt);
    still = !inside || me.x !== stood.x || me.z !== stood.z ? 0 : still + dt;
    stood = me;
    tell();
    const k = 1 - Math.exp(-dt * 11);
    const from = seen;
    seen = dt > 0 ? { x: seen.x + (me.x - seen.x) * k, z: seen.z + (me.z - seen.z) * k } : seen;
    const moved = Math.hypot(seen.x - from.x, seen.z - from.z);
    if (dt > 0) {
      stride += (moved / STRIDE) * Math.PI * 2;
      pace += ((moved / dt > 0.3 ? 1 : 0) - pace) * (1 - Math.exp(-dt * 5));
    }
    if (vr.active) {
      // 머리는 기기가 움직인다 — 흔들림 없이 몸의 자리만 맞춘다
      vr.frame(dt);
      const head = vr.head();
      if (inside) world.sense?.({ ...head, still, touring: false }, dt);
      world.frame(room, audio, { ...head, pitch: 0 }, time, dt, show);
      return;
    }
    const bob = calm ? 0 : pace;
    const sway = Math.sin(stride / 2) * 0.014 * bob;
    room.camera.position.set(seen.x + Math.cos(yaw) * sway, world.eye + Math.sin(stride) * 0.021 * bob, seen.z - Math.sin(yaw) * sway);
    room.camera.rotation.set(pitch, yaw, Math.sin(stride / 2) * 0.004 * bob, 'YXZ');
    if (inside) world.sense?.({ ...me, y: world.eye, yaw, pitch, still, touring: touring() }, dt);
    world.frame(room, audio, { ...me, yaw, pitch }, time, dt, show);
  }

  // ?still=1 — 화면 확인용: 스스로 돌지 않고 밖에서 한 걸음씩 부른다
  if (new URLSearchParams(location.search).has('still')) {
    Object.assign(window, {
      [world.debug]: {
        step,
        look: (x: number, z: number, y: number, p: number) => { me = { x, z }; seen = me; pace = 0; yaw = y; pitch = p; auto = false; },
        jump: (t: number) => { time = t; },
        where: () => ({ ...me, yaw, pitch, goal, held, still }),
      },
    });
  } else {
    let last = performance.now();
    let slow = 0;
    let frames = 0;
    // 헤드셋을 쓰면 three.js가 같은 함수를 기기의 박자로 부른다
    room.renderer.setAnimationLoop((now: number) => {
      const real = (now - last) / 1000;
      last = now;
      if (real < 0.25 && !vr.active) {
        frames += 1;
        if (real > (coarse ? 1 / 33 : 1 / 48)) slow += 1;
        if (frames === 90) {
          if (slow > 45 && room.soften()) fit();
          frames = 0;
          slow = 0;
        }
      }
      step(Math.min(Math.max(real, 0), 0.05));
    });
  }

  return {
    enter() {
      inside = true;
      if (world.idle) { idle = 0; tell(); }
      try {
        audio = world.voice();
        audio.on(true);
      } catch {
        audio = null; // 소리를 못 쓰는 기기에서도 관람은 된다
      }
      canvas.focus();
    },
    sound(on) { audio?.on(on); },
    toggleTour() {
      auto = !touring();
      idle = auto ? patience : 0;
      goal = null;
      tell();
    },
    headsetReady,
    async headset() {
      const ok = await vr.enter();
      if (ok) {
        idle = 0;
        goal = null;
        tell();
      }
      return ok;
    },
    close() {
      room.renderer.setAnimationLoop(null);
      clearTimeout(press);
      vr.close();
      ending.abort();
      audio?.close();
      room.close();
      canvas.remove();
    },
  };
}
