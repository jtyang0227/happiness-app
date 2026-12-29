/**
 * 휴대폰을 기울여 벽 만지기 — 기울인 쪽으로 구슬이 구르고, 구슬이 지나는 자리가 곧 손이다.
 * 읽는 것은 휴대폰이 기운 정도뿐이고 저장하지도 보내지도 않는다.
 */
export type Lean = { x: number; y: number };
/** 벽 위의 자리 0~1과 빠르기(벽의 짧은 쪽/초) */
export type Roll = { x: number; y: number; speed: number };

/** 이만큼은 기울어야 구른다 — 들고만 있어도 생기는 손떨림보다 크게 */
const HOLD = 0.03;
/** 기운 만큼 붙는 빠르기. 15도쯤 기울이면 1초 남짓에 벽을 가로지른다 */
const PUSH = 6.5;
const DRAG = 1.5;
const FASTEST = 2.6;
const BOUNCE = 0.5;
/** 들고 있는 자세가 바뀌면(눕거나 앉거나) 이만큼의 초에 걸쳐 그 자세가 새 기준이 된다 */
const SETTLE = 7;
/** 구슬이 멈춘 뒤 손을 거두기까지 */
const REST = 0.45;

const rad = Math.PI / 180;

/** 화면에서 무엇이 어느 쪽으로 끌리는지 — 오른쪽 +, 아래 +. angle은 화면이 돌아간 각도(가로로 들었을 때) */
export const pull = (beta: number, gamma: number, angle = 0): Lean => {
  const x = Math.cos(beta * rad) * Math.sin(gamma * rad);
  const y = Math.sin(beta * rad);
  const cos = Math.cos(angle * rad);
  const sin = Math.sin(angle * rad);
  return { x: x * cos + y * sin, y: y * cos - x * sin };
};

const past = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - HOLD);

/** 벽 위를 구르는 구슬 — 처음 든 자세가 기준이고, 거기서 기운 만큼 구른다 */
export class Marble {
  private x = 0.5;
  private y = 0.5;
  private vx = 0;
  private vy = 0;
  private base: Lean | null = null;

  /** w·h는 벽의 크기(px) — 세로로 긴 벽에서도 양쪽으로 같은 빠르기로 구른다 */
  roll(lean: Lean, dt: number, w: number, h: number): Roll {
    if (!this.base) this.base = { ...lean };
    const slow = 1 - Math.exp(-dt / SETTLE);
    this.base.x += (lean.x - this.base.x) * slow;
    this.base.y += (lean.y - this.base.y) * slow;
    const ax = past(lean.x - this.base.x);
    const ay = past(lean.y - this.base.y);
    const keep = Math.exp(-dt * DRAG);
    this.vx = (this.vx + ax * PUSH * dt) * keep;
    this.vy = (this.vy + ay * PUSH * dt) * keep;
    const fast = Math.hypot(this.vx, this.vy);
    if (fast > FASTEST) { this.vx *= FASTEST / fast; this.vy *= FASTEST / fast; }
    if (!ax && !ay && fast < 0.03) { this.vx = 0; this.vy = 0; }
    const short = Math.max(1, Math.min(w, h));
    const from = { x: this.x, y: this.y };
    this.x += (this.vx * dt * short) / Math.max(1, w);
    this.y += (this.vy * dt * short) / Math.max(1, h);
    if (this.x < 0 || this.x > 1) { this.x = this.x < 0 ? 0 : 1; this.vx *= -BOUNCE; }
    if (this.y < 0 || this.y > 1) { this.y = this.y < 0 ? 0 : 1; this.vy *= -BOUNCE; }
    // 가장자리에 붙어 있으면 밀고 있어도 멈춘 것이다
    const moved = Math.hypot((this.x - from.x) * w, (this.y - from.y) * h) / short;
    return { x: this.x, y: this.y, speed: dt > 0 ? moved / dt : 0 };
  }
}

type Asks = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/** 손에 들고 기울일 수 있는 기기인지 — 실제로 값이 오는지는 켜 봐야 안다 */
export const canTilt = () => typeof window !== 'undefined' && 'DeviceOrientationEvent' in window
  && Boolean(window.matchMedia?.('(hover: none) and (pointer: coarse)').matches);

export const tiltTrouble = (e: unknown) => ((e as Error)?.message === 'denied'
  ? '기울기를 읽도록 허용해야 쓸 수 있어요.'
  : '이 기기에서는 기울기를 읽지 못해요. 손가락으로 만져 주세요.');

export type Tilt = { stop: () => void };

/**
 * 누른 그 자리에서 불러야 한다(아이폰은 누름 없이 허용을 물을 수 없다).
 * onRoll은 구르는 동안 화면마다 불리고, 구슬이 멈추면 null이 한 번 온다.
 */
export async function openTilt(size: () => [number, number], onRoll: (at: Roll | null) => void): Promise<Tilt> {
  const ask = (DeviceOrientationEvent as Asks).requestPermission;
  if (ask && (await ask.call(DeviceOrientationEvent)) !== 'granted') throw new Error('denied');

  const marble = new Marble();
  let lean: Lean | null = null;
  let raf = 0;
  let last = 0;
  let still = REST;
  let open = true;
  let awake: { release: () => Promise<void> } | null = null;
  let first: () => void = () => {};
  const read = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    lean = pull(e.beta, e.gamma, window.screen?.orientation?.angle ?? (window as any).orientation ?? 0);
    first();
  };
  const stop = () => {
    open = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('deviceorientation', read);
    awake?.release().catch(() => {});
    awake = null;
    onRoll(null);
  };
  window.addEventListener('deviceorientation', read);
  const came = await new Promise<boolean>(done => { first = () => done(true); setTimeout(() => done(false), 1200); });
  if (!came) { stop(); throw new Error('none'); }

  const tick = (at: number) => {
    if (!open) return;
    raf = requestAnimationFrame(tick);
    const dt = last ? Math.min(0.05, (at - last) / 1000) : 0;
    last = at;
    if (!lean || !dt) return;
    const [w, h] = size();
    const now = marble.roll(lean, dt, w, h);
    const was = still;
    still = now.speed > 0.04 ? 0 : still + dt;
    if (still < REST) onRoll(now);
    else if (was < REST) onRoll(null);
  };
  raf = requestAnimationFrame(tick);
  // 화면을 만지지 않고 놀기 때문에 그동안 화면이 꺼지지 않게 한다(안 되는 기기에서는 그냥 둔다)
  (navigator as any).wakeLock?.request('screen').then((lock: any) => { if (open) awake = lock; else lock.release().catch(() => {}); }).catch(() => {});
  return { stop };
}
