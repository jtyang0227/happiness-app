import type { WallPhoto } from './wallPhotos';

/**
 * 첫 화면 사진 벽의 게임 엔진(Godot, apps/wall) 연결.
 * 엔진과 캔버스는 화면을 옮겨 다녀도 하나만 두고 다시 붙인다(다시 받지도, 다시 켜지도 않는다).
 * 약속: 엔진이 window.happyWall을 매 프레임 읽는다(손 자리·쉬기·다음 사진) — apps/wall/scripts/web.gd와 짝.
 */
// 엔진(9.5MB)과 벽 장면(35KB)의 버전을 따로 올린다 — 장면만 바뀌면 이미 받은 엔진을 다시 받지 않는다
const ENGINE_BASE = '/wall/v1';
const SCENE_BASE = '/wall/v2';

type Pixels = { id: string; w: number; h: number; data: Uint8Array };
type Bridge = {
  rows: number; paused: boolean; hands: string; photo: Pixels | null;
  ready: () => void; want: () => void; shown: (id: string) => void; slow: () => void;
};
export type WallState = 'off' | 'loading' | 'on' | 'dead';
type Listener = (state: WallState, currentKey: string | null) => void;

let state: WallState = 'off';
let canvas: HTMLCanvasElement | null = null;
let bridge: Bridge | null = null;
let queue: WallPhoto[] = [];
let next = 0;
let current: string | null = null;
let showing: WallPhoto | null = null;
let longest = 1600;
let listener: Listener | null = null;

const tell = () => listener?.(state, current);

/** 느린 회선·움직임 줄이기·그래픽을 못 쓰는 기기에서는 엔진을 받지 않고 사진만 보여 준다 */
export function wallCanRun(): boolean {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined' || !('DecompressionStream' in window)) return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  const net = (navigator as any).connection;
  if (net?.saveData || /(^|-)[23]g$/.test(net?.effectiveType || '')) return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

async function pixels(photo: WallPhoto): Promise<Pixels> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = photo.src;
  await img.decode();
  const k = Math.min(1, longest / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d canvas');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { id: photo.key, w: c.width, h: c.height, data: new Uint8Array(ctx.getImageData(0, 0, c.width, c.height).data.buffer) };
}

/** 다음 사진을 엔진 앞에 놓는다. 못 읽는 사진(다른 사이트 사진 등)은 건너뛴다 */
async function offer() {
  for (let tries = 0; tries < queue.length && bridge; tries++) {
    const photo = queue[next++ % queue.length];
    if (photo.key === current) continue;
    try { bridge.photo = await pixels(photo); return; } catch { /* 다음 사진으로 */ }
  }
}

function fail() {
  state = 'dead';
  if (bridge) bridge.paused = true;
  canvas?.remove();
  tell();
}

async function wallFetch(file: string): Promise<Response> {
  if (!file.endsWith('.wasm')) return fetch(file);
  const packed = await fetch(`${ENGINE_BASE}/engine.bin`);
  if (!packed.ok || !packed.body) throw new Error('engine');
  return new Response(packed.body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': 'application/wasm' } });
}

function script(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(src));
    document.head.appendChild(el);
  });
}

async function boot() {
  const w = window as any;
  const title = document.title;
  bridge = {
    rows: window.innerWidth < 768 ? 200 : 270,
    paused: false,
    hands: '',
    photo: null,
    ready: () => { document.title = title; state = 'on'; tell(); },
    want: () => { offer(); },
    shown: (id) => { current = id; tell(); offer(); },
    slow: () => fail(),
  };
  w.happyWall = bridge;
  w.happyWallFetch = wallFetch;
  // 첫 사진은 지금 화면에 보이는 그 사진이어야 이어져 보인다
  const first = showing || queue[0];
  bridge.photo = await pixels(first);
  current = first.key;
  next = queue.findIndex(p => p.key === first.key) + 1;
  await script(`${ENGINE_BASE}/wall.js`);
  const engine = new w.HappyWallEngine({
    args: ['--audio-driver', 'Dummy'], canvas, canvasResizePolicy: 0, focusCanvas: false,
    executable: `${ENGINE_BASE}/wall`, mainPack: `${SCENE_BASE}/wall.pck`, unloadAfterInit: false,
    onPrint: () => {}, onPrintError: () => {},
  });
  await engine.startGame();
  document.title = title;
}

export const wall = {
  state: () => state,
  current: () => current,

  /** 화면(React)에 캔버스를 붙인다. 떼는 함수를 돌려준다 */
  attach(box: HTMLElement, onChange: Listener): () => void {
    listener = onChange;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'happy-wall-canvas';
      canvas.tabIndex = -1;
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;outline:none';
      canvas.addEventListener('webglcontextlost', () => { if (state !== 'dead') fail(); });
    }
    if (state !== 'dead') box.appendChild(canvas);
    return () => {
      if (listener === onChange) listener = null;
      if (bridge) { bridge.paused = true; bridge.hands = ''; }
      if (canvas?.parentElement === box) canvas.remove();
    };
  },

  photos(list: WallPhoto[], onScreen: WallPhoto) {
    // 뒤늦게 온 목록은 처음부터 — 회원 사진이 앞에 있다
    if (list !== queue) next = 0;
    queue = list;
    longest = window.innerWidth < 768 ? 1280 : 1600;
    if (state === 'off') { showing = onScreen; current = onScreen.key; }
  },

  start() {
    if (state !== 'off' || !queue.length) return;
    state = 'loading';
    boot().catch(() => fail());
  },

  size(width: number, height: number) {
    if (!canvas || width < 8 || height < 8) return;
    const k = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * k);
    canvas.height = Math.round(height * k);
  },

  pause(on: boolean) { if (bridge) bridge.paused = on; },

  /** 손 자리(0~1). 끝의 1은 "방금 움직였다"는 표시로, 엔진이 읽고 지운다 */
  hands(all: Map<number, [number, number]>) {
    if (!bridge) return;
    bridge.hands = Array.from(all, ([id, [x, y]]) => `p${id},${x.toFixed(4)},${y.toFixed(4)},1;`).join('');
  },
};
