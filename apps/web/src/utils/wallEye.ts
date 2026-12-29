/**
 * 카메라로 몸짓 읽기 — 화면을 64×36으로 줄여 방금 움직인 자리만 찾는다.
 * 영상은 저장하지도 보내지도 않는다. 바로 앞 한 장과 견주고 버린다.
 */
export const GRID = { w: 64, h: 36 };
/** 이만큼은 달라져야 움직임이다(0~1 밝기). 어두운 방의 화면 잡음보다 크게 */
const NOISE = 0.05;
/** 손 하나를 찾는 너비(칸)와, 이만큼 모여야 손으로 보는 양 */
const REACH = 5.5;
const ENOUGH = 1.1;
/** 화면이 한꺼번에 이만큼 달라지면 불이 켜졌거나 카메라가 흔들린 것이다 */
const MANY = 0.5;
/** 이만큼 연달아 안 보이면 손을 거둔 것 */
const GONE = 5;
/** 화면 가장자리까지 팔을 뻗지 않아도 벽 끝에 닿게 */
const STRETCH = 1.3;

/** 벽 위의 자리 0~1. id는 손가락·마우스 번호와 겹치지 않게 음수 */
export type SeenHand = { id: number; x: number; y: number };
type Track = { id: number; cx: number; cy: number; miss: number };

const reach = (v: number) => Math.min(1, Math.max(0, (v - 0.5) * STRETCH + 0.5));

/** 밝기 그림(0~1, 64×36)을 차례로 받아 움직이는 손 둘까지 좇는다 */
export class Follow {
  /** 방금 달라진 만큼 — 아래 줄의 작은 그림에 그대로 그린다 */
  readonly moved = new Float32Array(GRID.w * GRID.h);
  private before: Float32Array | null = null;
  private left = new Float32Array(GRID.w * GRID.h);
  private tracks: Track[] = [];

  look(now: Float32Array): SeenHand[] {
    const { w, h } = GRID;
    const { moved, left, before } = this;
    this.before = now;
    if (!before) return [];
    const gaps = new Float32Array(now.length);
    for (let i = 0; i < gaps.length; i++) gaps[i] = Math.abs(now[i] - before[i]);
    // 잡음은 화면마다 다르다. 가운데 값이 그 화면의 잡음이다
    const floor = Math.max(NOISE, gaps.slice().sort()[gaps.length >> 1] * 3);
    let many = 0;
    for (let i = 0; i < gaps.length; i++) {
      const v = Math.max(0, gaps[i] - floor);
      if (gaps[i] > NOISE) many++;
      moved[i] = v;
      left[i] = v;
    }
    if (many > gaps.length * MANY) { moved.fill(0); left.fill(0); }

    this.tracks = this.tracks.filter(t => {
      const at = this.gather(t.cx, t.cy);
      if (at.sum < ENOUGH) return ++t.miss < GONE;
      t.miss = 0; t.cx = at.x; t.cy = at.y;
      this.clear(t);
      return true;
    });
    while (this.tracks.length < 2) {
      let best = 0, sum = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const v = left[i] * 2 + left[i - 1] + left[i + 1] + left[i - w] + left[i + w];
        if (v > sum) { sum = v; best = i; }
      }
      if (!sum) break;
      const at = this.gather(best % w, Math.floor(best / w));
      if (at.sum < ENOUGH * 1.4) break;
      const t = { id: this.tracks.some(v => v.id === -1) ? -2 : -1, cx: at.x, cy: at.y, miss: 0 };
      this.clear(t);
      this.tracks.push(t);
    }
    // 앞 카메라는 거울이 아니다. 내 오른손이 벽의 오른쪽에 오게 뒤집는다
    return this.tracks.filter(t => !t.miss).map(t => ({ id: t.id, x: reach(1 - (t.cx + 0.5) / w), y: reach((t.cy + 0.5) / h) }));
  }

  /** 움직임이 모인 가운데로 네 번 다가간다 */
  private gather(x: number, y: number) {
    const { w, h } = GRID;
    let sum = 0;
    for (let turn = 0; turn < 4; turn++) {
      let sx = 0, sy = 0; sum = 0;
      const y0 = Math.max(0, Math.floor(y - REACH * 2)), y1 = Math.min(h - 1, Math.ceil(y + REACH * 2));
      const x0 = Math.max(0, Math.floor(x - REACH * 2)), x1 = Math.min(w - 1, Math.ceil(x + REACH * 2));
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const v = this.left[j * w + i];
        if (!v) continue;
        const g = v * Math.exp(-((i - x) ** 2 + (j - y) ** 2) / (2 * REACH * REACH));
        sum += g; sx += g * i; sy += g * j;
      }
      if (!sum) break;
      x = sx / sum; y = sy / sum;
    }
    return { x, y, sum };
  }

  /** 찾은 손 둘레는 지운다 — 같은 손을 두 번 세지 않게 */
  private clear(t: Track) {
    const { w, h } = GRID;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if ((i - t.cx) ** 2 + (j - t.cy) ** 2 < (REACH * 2.4) ** 2) this.left[j * w + i] = 0;
    }
  }
}

/** 카메라가 있을 만하고, 손가락 대신 마우스를 쓰는 기기에서만. 손에 든 휴대폰은 화면 전체가 흔들린다 */
export const canSee = () => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
  && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** 못 켰을 때 알릴 말 */
export function eyeTrouble(e: unknown): string {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return '카메라를 허용하지 않아 켜지 못했어요. 주소창 옆 카메라 표시에서 바꿀 수 있어요.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '연결된 카메라를 찾지 못했어요.';
  if (name === 'NotReadableError' || name === 'AbortError') return '다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.';
  return '카메라를 켜지 못했어요. 잠시 뒤 다시 눌러 주세요.';
}

export type Eye = { stop: () => void };

/**
 * 카메라를 켜고 손을 좇는다. onHands는 화면이 그려질 때마다 부른다(카메라는 초당 15~30장이라 그 사이를 이어 준다).
 * view가 있으면 카메라가 본 움직임만 작게 그린다. 카메라가 스스로 꺼지면 onEnd.
 */
export async function openEye(onHands: (hands: SeenHand[]) => void, onEnd: () => void, view: () => HTMLCanvasElement | null): Promise<Eye> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 320 }, height: { ideal: 180 }, frameRate: { ideal: 30 }, facingMode: 'user' } });
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  const canvas = document.createElement('canvas');
  canvas.width = GRID.w;
  canvas.height = GRID.h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const follow = new Follow();
  let goal: SeenHand[] = [];
  let shown: SeenHand[] = [];
  let raf = 0, last = 0, read = 0, time = -1, open = true;

  const stop = () => {
    if (!open) return;
    open = false;
    cancelAnimationFrame(raf);
    stream.getTracks().forEach(t => t.stop());
    video.srcObject = null;
    onHands([]);
  };
  const end = () => { if (open) { stop(); onEnd(); } };
  stream.getTracks().forEach(t => t.addEventListener('ended', end));

  const paint = () => {
    const c = view()?.getContext('2d');
    if (!c) return;
    const img = c.createImageData(GRID.w, GRID.h);
    for (let y = 0; y < GRID.h; y++) for (let x = 0; x < GRID.w; x++) {
      const v = Math.min(255, follow.moved[y * GRID.w + (GRID.w - 1 - x)] * 1400);
      img.data.set([255, 255, 255, v], (y * GRID.w + x) * 4);
    }
    c.putImageData(img, 0, 0);
  };
  const tick = (at: number) => {
    if (!open) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (at - last) / 1000);
    last = at;
    if (ctx && video.readyState >= 2 && video.currentTime !== time && at - read > 40) {
      read = at;
      time = video.currentTime;
      ctx.drawImage(video, 0, 0, GRID.w, GRID.h);
      const { data } = ctx.getImageData(0, 0, GRID.w, GRID.h);
      const now = new Float32Array(GRID.w * GRID.h);
      for (let i = 0; i < now.length; i++) now[i] = (data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11) / 255;
      goal = follow.look(now);
      paint();
    }
    const pull = 1 - Math.exp(-dt * 14);
    const next = goal.map(g => {
      const was = shown.find(s => s.id === g.id);
      return was ? { id: g.id, x: was.x + (g.x - was.x) * pull, y: was.y + (g.y - was.y) * pull } : g;
    });
    if (next.length || shown.length) onHands(next);
    shown = next;
  };
  try {
    await video.play();
  } catch (e) {
    stop();
    throw e;
  }
  raf = requestAnimationFrame(tick);
  return { stop };
}
