import { ramp } from '@exhibit/ui';
import { groundAt, type Side, type Vec3, type View } from './scene';

/**
 * 손끝에 모아 던지는 불빛들. 자리는 화면 좌표(세로 -1~1, 위가 1)다.
 * 가까운 쪽 지구로 끌려가고, 가운데에서는 잠깐 떠 있는다.
 */
interface Light {
  x: number; y: number; vx: number; vy: number;
  age: number;
  /** 땅 위를 이만큼 지나면 내려앉는다 */
  depth: number;
  sunk: number;
  /** 잡고 있는 손. 놓이면 null */
  hand: number | null;
  /** 손 둘레를 도는 각과 거리 */
  spin: number; orbit: number;
  /** 보는 사람이 띄운 것인지. 저절로 오가는 것은 세지 않는다 */
  mine: boolean;
  trail: number[];
}
interface Hand {
  x: number; y: number; vx: number; vy: number; since: number; next: number;
  /** 불빛을 모은 쪽. 가만히 놓으면 그 반대쪽으로 간다 */
  from: Side;
}
export interface Wave { side: Side; at: Vec3; age: number; strength: number }
/** 별이 된 불빛. x는 화면 너비의 절반을 1로 본다 */
interface Star { x: number; y: number; delay: number }

const PULL = 0.95;
const MAX_LIGHTS = 220;
const MAX_HELD = 60;
const MAX_STARS = 260;
export const MAX_WAVES = 12;
const TRAIL = 9;
/** 점 하나가 쓰는 숫자의 수: x, y, 지름, 밝기, 흰 정도 */
export const STRIDE = 5;
export const MAX_POINTS = MAX_LIGHTS * (TRAIL + 1) + MAX_STARS;

/** 가까운 쪽 지구로 끌리는 힘. 한가운데는 0 */
const pull = (y: number) => PULL * Math.max(-1, Math.min(1, y / 0.25));

/** 가운데를 겨우 넘어가는 빠르기 */
const escape = (y: number) => Math.sqrt(2 * PULL * Math.abs(y)) + 0.12;

export class Flock {
  lights: Light[] = [];
  waves: Wave[] = [];
  stars: Star[] = [];
  hands = new Map<number, Hand>();
  /** 이번 바퀴에 띄운 불빛의 수 */
  count = 0;
  readonly points = new Float32Array(MAX_POINTS * STRIDE);
  /** 마지막으로 본 장면. 짧게 톡 친 자리가 땅인지 알아본다 */
  private view: View | null = null;

  constructor(private readonly random: () => number = Math.random) {}

  press(id: number, x: number, y: number): void {
    this.hands.set(id, { x, y, vx: 0, vy: 0, since: 0, next: 0, from: y > 0 ? 1 : -1 });
  }

  move(id: number, x: number, y: number, dt: number): void {
    const h = this.hands.get(id);
    if (!h) return;
    // 손의 빠르기는 조금 누그러뜨려 던질 때 튀지 않게 한다
    const k = Math.min(1, dt * 18);
    if (dt > 0) {
      h.vx += ((x - h.x) / dt - h.vx) * k;
      h.vy += ((y - h.y) / dt - h.vy) * k;
    }
    h.x = x;
    h.y = y;
  }

  /** 손을 놓는다. 빠르게 움직이던 중이면 그쪽으로 던지고, 아니면 저쪽 지구로 떠오른다 */
  release(id: number): void {
    const h = this.hands.get(id);
    if (!h) return;
    this.hands.delete(id);
    // 톡 치기만 해도 몇 개는 건너간다
    if (h.since < 0.15 && this.view && groundAt(this.view, h.x, h.y)) {
      for (let i = 0; i < 3; i++) this.add(h.x + (this.random() - 0.5) * 0.08, h.y + (this.random() - 0.5) * 0.05, id, true);
    }
    const speed = Math.hypot(h.vx, h.vy);
    const scale = speed > 2.6 ? 2.6 / speed : 1;
    for (const l of this.lights) {
      if (l.hand !== id) continue;
      l.hand = null;
      const loose = 0.75 + 0.5 * this.random();
      if (speed > 0.45) {
        l.vx = h.vx * scale * loose + (this.random() - 0.5) * 0.25;
        l.vy = h.vy * scale * loose + (this.random() - 0.5) * 0.25;
        // 저쪽으로 던졌으면 힘이 모자라도 가운데는 넘겨 준다
        if (Math.sign(h.vy) !== Math.sign(l.y)) l.vy = Math.sign(h.vy) * Math.max(Math.abs(l.vy), escape(l.y) * (1 + 0.3 * this.random()));
      } else this.rise(l, -h.from as Side);
    }
  }

  /** 가운데를 넘어갈 만큼의 빠르기로 저쪽을 향한다 */
  private rise(l: Light, to: Side): void {
    l.vy = to * (Math.sign(l.y) === to ? 0.12 : escape(l.y)) * (1 + 0.15 * this.random());
    l.vx = (this.random() - 0.5) * 0.35;
  }

  private add(x: number, y: number, hand: number | null, mine: boolean): Light | null {
    if (this.lights.length >= MAX_LIGHTS) return null;
    const light: Light = {
      x, y, vx: 0, vy: 0, age: 0, sunk: 0, hand, mine, trail: [],
      depth: 0.04 + 0.42 * this.random() ** 1.5,
      spin: this.random() * Math.PI * 2,
      orbit: 0.012 + 0.11 * this.random(),
    };
    this.lights.push(light);
    if (mine) this.count += 1;
    return light;
  }

  /** 화면에 보이는 땅 한 곳에서 불빛 몇 개를 저쪽으로 띄운다 */
  launch(view: View, n: number, side: Side, mine: boolean): void {
    for (let tries = 0; tries < 24; tries++) {
      const x = (this.random() - 0.5) * Math.min(1.6, view.aspect * 1.4);
      const y = side * (0.2 + 0.65 * this.random());
      if (groundAt(view, x, y)?.side !== side) continue;
      for (let i = 0; i < n; i++) {
        const l = this.add(x + (this.random() - 0.5) * 0.09, y + (this.random() - 0.5) * 0.05, null, mine);
        if (l) this.rise(l, -side as Side);
      }
      return;
    }
  }

  private land(l: Light, view: View): void {
    // 위쪽이 이미 새벽하늘이면 그 자리에서 별이 된다
    if (l.mine && this.stars.length < MAX_STARS) {
      const free = view.scene.dawn > 0.5 && l.y > 0.1;
      this.stars.push(free
        ? { x: l.x / view.aspect, y: l.y, delay: -1 }
        : { x: (this.random() * 2 - 1) * 0.96, y: 0.14 + 0.82 * this.random(), delay: this.random() });
    }
    const spot = groundAt(view, l.x, l.y);
    if (!spot || (spot.side === 1 && view.scene.dawn > 0.2)) return;
    // 한꺼번에 가까이 내려앉으면 물결 하나를 키운다
    const near = this.waves.find((w) => w.side === spot.side && w.age < 0.6 && Math.hypot(w.at[0] - spot.at[0], w.at[1] - spot.at[1], w.at[2] - spot.at[2]) < 0.03);
    if (near) { near.strength = Math.min(1.6, near.strength + 0.2); return; }
    if (this.waves.length >= MAX_WAVES) this.waves.shift();
    this.waves.push({ side: spot.side, at: spot.at, age: 0, strength: 0.8 });
  }

  /** dt초만큼 나아간다 */
  step(dt: number, view: View): void {
    this.view = view;
    for (const [id, h] of this.hands) {
      h.since += dt;
      h.next -= dt;
      // 멈춰 있는 손은 던지는 힘이 식는다
      h.vx *= Math.exp(-dt * 6);
      h.vy *= Math.exp(-dt * 6);
      const held = this.lights.reduce((n, l) => n + (l.hand === id ? 1 : 0), 0);
      const spot = groundAt(view, h.x, h.y);
      if (h.next <= 0 && held < MAX_HELD && spot && !(spot.side === 1 && view.scene.dawn > 0.2)) {
        this.add(h.x + (this.random() - 0.5) * 0.16, h.y + (this.random() - 0.5) * 0.1, id, true);
        h.next = 0.045;
      }
      // 날아가던 불빛도 손에 닿으면 잡힌다
      for (const l of this.lights) {
        if (l.hand !== null || held >= MAX_HELD || l.age < 0.3 || Math.hypot(l.x - h.x, l.y - h.y) > 0.13) continue;
        l.hand = id;
        l.sunk = 0;
        if (!l.mine) { l.mine = true; this.count += 1; }
      }
    }

    const rest: Light[] = [];
    for (const l of this.lights) {
      l.age += dt;
      l.trail.unshift(l.x, l.y);
      if (l.trail.length > TRAIL * 2) l.trail.length = TRAIL * 2;
      const h = l.hand === null ? undefined : this.hands.get(l.hand);
      if (h) {
        l.spin += dt * (1.6 + 0.25 / (l.orbit + 0.05));
        const orbit = l.orbit * (0.8 + 0.35 * Math.sin(l.age * 2.6 + l.depth * 40));
        const tx = h.x + Math.cos(l.spin) * orbit, ty = h.y + Math.sin(l.spin) * orbit * 0.8;
        const k = 1 - Math.exp(-dt * 9);
        l.vx = ((tx - l.x) * k) / Math.max(dt, 1e-3);
        l.vy = ((ty - l.y) * k) / Math.max(dt, 1e-3);
        l.x += (tx - l.x) * k;
        l.y += (ty - l.y) * k;
        rest.push(l);
        continue;
      }
      const dawn = view.scene.dawn > 0.5 && l.y > 0;
      l.vy += (dawn ? -l.vy * 1.6 : pull(l.y)) * dt;
      l.vx += (Math.sin(l.age * 2.3 + l.spin) * 0.12 - l.vx * (dawn ? 1.6 : 0.25)) * dt;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      const spot = groundAt(view, l.x, l.y);
      if (spot && !dawn && Math.sign(l.vy) === spot.side) l.sunk += Math.hypot(l.vx, l.vy) * dt;
      const gone = Math.abs(l.y) > 1.05 || Math.abs(l.x) > view.aspect + 0.05;
      if (gone || l.sunk > l.depth || (dawn && l.y > 0.12 && Math.hypot(l.vx, l.vy) < 0.1) || l.age > 14) this.land(l, view);
      else rest.push(l);
    }
    this.lights = rest;
    for (const w of this.waves) w.age += dt;
    this.waves = this.waves.filter((w) => w.age < 7);
  }

  /** 새 바퀴. 날던 것과 별을 모두 비운다 */
  reset(): void {
    this.lights = [];
    this.waves = [];
    this.stars = [];
    this.count = 0;
  }

  /** 그릴 점을 채우고 그 수를 돌려준다 */
  write(view: View, seconds: number): number {
    const out = this.points;
    let n = 0;
    const put = (x: number, y: number, size: number, bright: number, pale: number) => {
      out.set([x, y, size, bright, pale], n * STRIDE);
      n += 1;
    };
    const { shade } = view.scene;
    for (const l of this.lights) {
      // 지평선 가까이는 멀리 있는 것이라 작다
      const size = 0.016 + 0.026 * Math.min(1, Math.abs(l.y));
      const bright = Math.min(1, l.age * 5) * shade;
      put(l.x, l.y, size, bright, 0);
      for (let i = 0; i < l.trail.length; i += 2) {
        const f = 1 - i / 2 / TRAIL;
        put(l.trail[i]!, l.trail[i + 1]!, size * (0.35 + 0.45 * f), bright * 0.42 * f * f, 0);
      }
    }
    if (view.scene.dawn > 0) {
      this.stars.forEach((s, i) => {
        const up = s.delay < 0 ? 1 : ramp(seconds, 133 + 7 * s.delay, 142 + 7 * s.delay);
        if (up === 0) return;
        const twinkle = 0.8 + 0.2 * Math.sin(seconds * 1.3 + i * 2.1);
        put(s.x * view.aspect * (0.35 + 0.65 * up), 0.01 + (s.y - 0.01) * up, 0.026 - 0.010 * up, Math.min(1, up * 6) * twinkle * shade * 0.95, up);
      });
    }
    return n;
  }
}
