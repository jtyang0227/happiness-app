import { Raycaster, Vector2, Plane, Vector3 } from 'three';
import { SLOT, dropAt, moodAt } from './cycle';
import { Room } from './room';
import { Sound } from './sound';
import { EYE, MAX_R, ROOM_R, SPEED, keepInside, stepTo, tourStep, turnToward, yawToward, type Spot } from './walk';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const cover = $('cover');
const enter = $<HTMLButtonElement>('enter');
const mute = $<HTMLButtonElement>('mute');
const tour = $<HTMLButtonElement>('tour');
const hint = $('hint');

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
/** 손을 떼고 이만큼 지나면 자동 관람으로 돌아간다(초) */
const IDLE = 25;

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
let soundOn = true;
let sound: Sound | null = null;
const keys = new Set<string>();

function start() {
  const room = new Room(canvas, coarse);

  const fit = () => {
    room.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, coarse ? 1.5 : 1.75));
  };
  addEventListener('resize', fit);
  fit();

  const touring = () => auto && idle >= IDLE;
  let shown = false;
  const mark = () => {
    shown = touring();
    tour.textContent = shown ? '자동 관람 멈추기' : '자동 관람';
    mute.textContent = soundOn ? '소리 끄기' : '소리 켜기';
  };
  /** 사람이 움직이면 자동 관람을 멈추고 넘겨준다 */
  const take = () => { idle = 0; };

  enter.addEventListener('click', () => {
    cover.hidden = true;
    document.body.classList.add('inside');
    try {
      sound = new Sound();
      sound.on(soundOn);
    } catch {
      sound = null; // 소리를 못 쓰는 기기에서도 관람은 된다
    }
    canvas.focus();
    setTimeout(() => hint.classList.add('gone'), 9000);
  });
  mute.addEventListener('click', () => { soundOn = !soundOn; sound?.on(soundOn); mark(); });
  tour.addEventListener('click', () => { auto = !touring(); idle = auto ? IDLE : 0; goal = null; mark(); });
  mark();

  const MOVES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  addEventListener('keydown', (e) => {
    if (cover.hidden && MOVES.includes(e.code)) { keys.add(e.code); goal = null; take(); e.preventDefault(); }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => sound?.rest(document.hidden));

  const ray = new Raycaster();
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  let drag: { id: number; x: number; y: number; far: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 };
    canvas.setPointerCapture(e.pointerId);
    take();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.far += Math.abs(dx) + Math.abs(dy);
    const turn = (coarse ? 1.5 : 1.1) / Math.min(innerWidth, innerHeight);
    yaw += dx * turn;
    pitch = Math.max(-1.1, Math.min(1.25, pitch + dy * turn));
    take();
  });
  const release = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    if (e.type === 'pointerup' && drag.far < 9) {
      ray.setFromCamera(new Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), room.camera);
      const hit = ray.ray.intersectPlane(ground, new Vector3());
      // 바닥을 누르면 거기로, 벽을 누르면 그쪽 벽 앞으로
      const far = hit && Math.hypot(hit.x, hit.z) < ROOM_R;
      const d = ray.ray.direction;
      goal = far ? keepInside(hit.x, hit.z) : keepInside(me.x + d.x * 30, me.z + d.z * 30);
      if (far) room.touch(goal.x, goal.z, 0.22, 0.05);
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
      sound?.foot(x, z);
    }
  }

  function step(dt: number, show = true) {
    time += dt;
    idle += dt;
    if (cover.hidden) move(dt);
    if (shown !== touring()) mark();
    const mood = moodAt(time);
    const now = Math.floor(time / SLOT);
    if (now !== slot) {
      slot = now;
      const d = dropAt(slot, mood.drops, MAX_R);
      if (d) {
        room.touch(d.x, d.z, 0.2, 0.13 * d.strength);
        sound?.drop(d.x, d.z, d.pitch, d.strength);
      }
    }
    room.camera.position.set(me.x, EYE, me.z);
    room.camera.rotation.set(pitch, yaw, 0, 'YXZ');
    sound?.follow(mood, me.x, me.z, yaw);
    room.draw(time, dt, mood, show);
  }

  // ?still=1 — 화면 확인용: 스스로 돌지 않고 밖에서 한 걸음씩 부른다
  if (new URLSearchParams(location.search).has('still')) {
    Object.assign(window, {
      sumgol: { step, look: (x: number, z: number, y: number, p: number) => { me = { x, z }; yaw = y; pitch = p; auto = false; }, jump: (t: number) => { time = t; }, where: () => ({ ...me, yaw, pitch, goal }) },
    });
    return;
  }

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
    step(Math.min(real, 0.05));
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

try {
  start();
} catch {
  $('about').textContent = '이 브라우저에서는 3D 화면을 열 수 없어요. 크롬이나 사파리 최신판으로 열어 주세요.';
  enter.hidden = true;
}
