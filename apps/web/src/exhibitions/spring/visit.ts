import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { SLOT, dropAt, moodAt } from './cycle';
import { Room } from './room';
import { Sound } from './sound';
import { EYE, MAX_R, ROOM_R, SPEED, keepInside, stepTo, tourStep, turnToward, yawToward, type Spot } from './walk';

/** 손을 떼고 이만큼 지나면 자동 관람으로 돌아간다(초) */
const IDLE = 25;
const MOVES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export interface Visit {
  /** 안내 화면을 닫고 걷기 시작 — 소리는 누른 순간에만 켤 수 있어 여기서 만든다 */
  enter(): void;
  sound(on: boolean): void;
  toggleTour(): void;
  /** 그리기·입력·소리·그래픽 메모리를 모두 정리한다 */
  close(): void;
}

/** host 안에 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다. onTour는 자동 관람이 켜지고 꺼질 때 불린다 */
export function openSpringRoom(host: HTMLElement, onTour: (on: boolean) => void): Visit {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;

  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '둥근 방 가운데에서 물이 솟고 빛줄기가 벽을 타고 오르는 3D 전시장');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;cursor:grab';

  const room = new Room(canvas, coarse);
  host.appendChild(canvas);
  const ending = new AbortController();
  const { signal } = ending;

  let me: Spot = keepInside(0, 7.4);
  let yaw = 0;
  let pitch = 0.06;
  let goal: Spot | null = null;
  let time = 8;
  let slot = Math.floor(time / SLOT);
  let walked = 0;
  let left = false;
  let idle = IDLE;
  let auto = !calm;
  let inside = false;
  let audio: Sound | null = null;
  let frame = 0;
  const keys = new Set<string>();

  const fit = () => room.resize(host.clientWidth, host.clientHeight, Math.min(devicePixelRatio, coarse ? 1.5 : 1.75));
  addEventListener('resize', fit, { signal });
  fit();

  const touring = () => auto && idle >= IDLE;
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
  addEventListener('keyup', (e) => keys.delete(e.code), { signal });
  addEventListener('blur', () => keys.clear(), { signal });
  document.addEventListener('visibilitychange', () => audio?.rest(document.hidden), { signal });

  const ray = new Raycaster();
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  let drag: { id: number; x: number; y: number; far: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 };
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
    const turn = (coarse ? 1.5 : 1.1) / Math.min(host.clientWidth, host.clientHeight);
    yaw += dx * turn;
    pitch = Math.max(-1.1, Math.min(1.25, pitch + dy * turn));
    idle = 0;
  });
  const release = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    if (e.type === 'pointerup' && drag.far < 9) {
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), room.camera);
      const hit = ray.ray.intersectPlane(ground, new Vector3());
      // 바닥을 누르면 거기로, 벽을 누르면 그쪽 벽 앞으로
      const onFloor = hit && Math.hypot(hit.x, hit.z) < ROOM_R;
      const d = ray.ray.direction;
      goal = onFloor ? keepInside(hit.x, hit.z) : keepInside(me.x + d.x * 30, me.z + d.z * 30);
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
      const k = (SPEED * dt) / Math.hypot(fwd, side);
      me = keepInside(me.x + (-Math.sin(yaw) * fwd + Math.cos(yaw) * side) * k, me.z + (-Math.cos(yaw) * fwd - Math.sin(yaw) * side) * k);
    } else if (goal) {
      me = stepTo(me, goal, SPEED * dt);
      idle = 0;
      if (Math.hypot(me.x - goal.x, me.z - goal.z) < 0.03) goal = null;
    } else if (touring()) {
      me = tourStep(me, time, dt);
      const up = moodAt(time);
      yaw = turnToward(yaw, yawToward(-me.x, -me.z) + 0.45 * Math.sin(time * 0.07), 0.22 * dt);
      pitch += (0.02 + 0.42 * Math.min(1, up.rise) - pitch) * 0.25 * dt;
    }
    walked += Math.hypot(me.x - before.x, me.z - before.z);
    if (walked > 0.68) {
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
    if (inside) move(dt);
    tell();
    const mood = moodAt(time);
    const now = Math.floor(time / SLOT);
    if (now !== slot) {
      slot = now;
      const d = dropAt(slot, mood.drops, MAX_R);
      if (d) {
        room.touch(d.x, d.z, 0.2, 0.13 * d.strength);
        audio?.drop(d.x, d.z, d.pitch, d.strength);
      }
    }
    room.camera.position.set(me.x, EYE, me.z);
    room.camera.rotation.set(pitch, yaw, 0, 'YXZ');
    audio?.follow(mood, me.x, me.z, yaw);
    room.draw(time, dt, mood, show);
  }

  // ?still=1 — 화면 확인용: 스스로 돌지 않고 밖에서 한 걸음씩 부른다
  if (new URLSearchParams(location.search).has('still')) {
    Object.assign(window, {
      springRoom: {
        step,
        look: (x: number, z: number, y: number, p: number) => { me = { x, z }; yaw = y; pitch = p; auto = false; },
        jump: (t: number) => { time = t; },
        where: () => ({ ...me, yaw, pitch, goal }),
      },
    });
  } else {
    let last = performance.now();
    let slow = 0;
    let frames = 0;
    const loop = (now: number) => {
      const real = (now - last) / 1000;
      last = now;
      if (real < 0.25) {
        frames += 1;
        if (real > (coarse ? 1 / 33 : 1 / 48)) slow += 1;
        if (frames === 90) {
          if (slow > 45 && room.soften()) fit();
          frames = 0;
          slow = 0;
        }
      }
      step(Math.min(Math.max(real, 0), 0.05));
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
  }

  return {
    enter() {
      inside = true;
      try {
        audio = new Sound();
        audio.on(true);
      } catch {
        audio = null; // 소리를 못 쓰는 기기에서도 관람은 된다
      }
      canvas.focus();
    },
    sound(on) { audio?.on(on); },
    toggleTour() {
      auto = !touring();
      idle = auto ? IDLE : 0;
      goal = null;
      tell();
    },
    close() {
      cancelAnimationFrame(frame);
      ending.abort();
      audio?.close();
      room.close();
      canvas.remove();
    },
  };
}
