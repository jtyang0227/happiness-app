import type { WallPhoto } from './wallPhotos';
import type { WallPiece, WallShow } from './wallPieces';
import { WALL_ENGINE, engineCanRun, engineFetch, engineScript } from './godotEngine';
import { canFilm, WallCamera } from './wallFilm';
import { WallSound, type Moment } from './wallSound';

/**
 * 첫 화면 사진 벽의 게임 엔진(Godot, apps/wall) 연결.
 * 엔진과 캔버스는 화면을 옮겨 다녀도 하나만 두고 다시 붙인다(다시 받지도, 다시 켜지도 않는다).
 * 약속: 엔진이 window.happyWall을 매 프레임 읽는다(작품·손 자리·쉬기·다음 사진) — apps/wall/scripts/web.gd와 짝.
 */
// 엔진(3.3MB)과 벽 장면(340KB)의 버전을 따로 올린다 — 장면만 바뀌면 이미 받은 엔진을 다시 받지 않는다
const SCENE_BASE = '/wall/v6';
/** apps/wall/project.godot의 config/name */
const ENGINE_TITLE = 'Happiness 벽';

/** 벽 위의 손. 자리는 0~1, down = 누르고 있는 중 */
export type WallHand = { x: number; y: number; down: boolean };
type Pixels = { id: string; w: number; h: number; data: Uint8Array };
type Bridge = {
  /** 걸 작품과, 차례로 걸 때 처음 걸 작품. ask = 작품을 바꿔 달라는 표시(엔진이 읽고 지운다) */
  piece: WallShow; first: WallPiece; ask: boolean;
  /** 작품이 스스로 하는 공연은 둘씩 있다 — 참이면 두 번째 공연부터 */
  again: boolean;
  /** 다음 작품으로 넘겨 달라는 표시(엔진이 읽고 지운다), 공연과 공연 사이에 또렷한 사진을 보여 주는 시간(초) */
  next: boolean; tempo: number;
  /** 보는 사람이 제 사진을 골랐다는 표시 — 뒤에 이미 다른 사진이 걸려 있어도 앞 사진이 또렷할 때 바꿔 건다(엔진이 걸고 지운다) */
  swap: boolean;
  /** 촘촘함. 0 넓은 화면, 1 휴대폰 */
  level: number;
  paused: boolean; hands: string; photo: Pixels | null;
  ready: () => void; want: () => void; shown: (id: string) => void; hung: (piece: WallPiece) => void; slow: (piece: WallPiece) => void;
  /** 소리를 켠 동안에만 엔진이 매 프레임 손의 세기·자리를 알려 준다 */
  sound: boolean;
  /** 영상으로 옮기는 동안에는 멈춘 사진도 매 프레임 그린다 — 안 그린 프레임의 엔진 캔버스는 브라우저에 따라 비어 있을 수 있다 */
  film: boolean;
  hear: (energy: number, where: number, still: number) => void; pluck: (x: number, hard: number) => void; ring: (moment: Moment) => void;
};
/** slow = 지금 고른 작품만 이 기기에 버겁다(다른 작품은 된다) */
export type WallState = 'off' | 'loading' | 'on' | 'slow' | 'dead';
type Listener = (state: WallState, currentKey: string | null, piece: WallPiece) => void;

let state: WallState = 'off';
let canvas: HTMLCanvasElement | null = null;
let bridge: Bridge | null = null;
let queue: WallPhoto[] = [];
let next = 0;
let current: string | null = null;
let showing: WallPhoto | null = null;
let longest = 1920;
let listener: Listener | null = null;
let show: WallShow = 'tour';
let hanging: WallPiece = 'prints';
let resting = false;
let sound: WallSound | null = null;
let tempo = 1.2;
/** 놓으려던 사진들의 차례 — 늦게 읽힌 옛 사진이 새로 고른 사진을 덮지 않게. picking = 고른 사진을 읽는 중이라 다른 사진은 놓지 않는다 */
let offers = 0;
let picks = 0;
let picking = false;
/** 엔진이 첫 사진을 걸었다 */
let opened = false;
/** 다음 사진이 벽을 다 채운 횟수, 영상을 찍는 동안 매 프레임 또렷함(0~1)을 받는 곳 */
let turns = 0;
let watch: ((still: number) => void) | null = null;
/** 움직였는데 엔진이 아직 못 읽은 손 */
const fresh = new Set<number>();
const heavy = new Set<WallPiece>();

const tell = () => listener?.(state, current, hanging);
const unread = () => Boolean(bridge?.hands.includes(',m;'));
const rest = () => {
  const quiet = resting || state === 'slow';
  if (bridge) bridge.paused = quiet;
  sound?.rest(quiet || document.hidden);
};

// 차례로 거는 화면은 지난번에 마지막으로 본 작품 다음부터 — 처음 온 사람은 낱장부터. 차례는 apps/wall Piece.KINDS와 같다
const ORDER: WallPiece[] = ['prints', 'blocks', 'kaleido', 'sand', 'pond', 'silk', 'pane', 'scales', 'ink', 'strings', 'oil', 'wings', 'darkroom'];
const LAST = 'wall_last_shown';
function opening(): WallPiece {
  try { return ORDER[(ORDER.indexOf(localStorage.getItem(LAST) as WallPiece) + 1) % ORDER.length]; } catch { return ORDER[0]; }
}
/** 처음 온 사람에게는 첫 공연부터, 다시 온 사람에게는 절반쯤 두 번째 공연부터 — 올 때마다 조금 다르게 보인다 */
function again(): boolean {
  try { return localStorage.getItem(LAST) !== null && Math.random() < .5; } catch { return false; }
}
const remember = (piece: WallPiece) => { try { localStorage.setItem(LAST, piece); } catch { /* 저장을 막은 브라우저 */ } };

/** 느린 회선·움직임 줄이기·그래픽을 못 쓰는 기기에서는 엔진을 받지 않고 사진만 보여 준다 */
export function wallCanRun(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  const net = (navigator as any).connection;
  if (net?.saveData || /(^|-)[23]g$/.test(net?.effectiveType || '')) return false;
  return engineCanRun();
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
async function offer(mine = false): Promise<boolean> {
  const turn = ++offers;
  for (let tries = 0; tries < queue.length; tries++) {
    const photo = queue[next++ % queue.length];
    if (photo.key === current && queue.length > 1) continue;
    const ready = await pixels(photo).catch(() => null); // 못 읽으면 다음 사진으로
    if (turn !== offers || !bridge) return false;
    if (!ready) continue;
    bridge.photo = ready;
    if (mine) bridge.swap = true;
    return true;
  }
  return false;
}

function fail() {
  state = 'dead';
  if (bridge) bridge.paused = true;
  wall.sound(false);
  canvas?.remove();
  tell();
}

async function boot() {
  const w = window as any;
  // 엔진은 켜지면서 창 이름을 제 이름으로 바꾼다 — 그 사이 다른 화면이 붙인 이름은 건드리지 않는다
  let title = document.title;
  const rename = () => { if (document.title === ENGINE_TITLE) document.title = title; };
  bridge = {
    piece: show,
    first: show === 'tour' ? opening() : show,
    again: again(),
    ask: false,
    next: false,
    swap: false,
    tempo,
    level: window.innerWidth < 768 ? 1 : 0,
    paused: resting,
    hands: '',
    photo: null,
    ready: () => { rename(); state = 'on'; tell(); },
    want: () => { opened = true; if (!picking) offer(); },
    shown: (id) => { current = id; turns += 1; tell(); if (!picking) offer(); },
    hung: (piece) => { hanging = piece; if (show === 'tour') remember(piece); sound?.hang(piece); tell(); },
    slow: (piece) => {
      heavy.add(piece);
      if (show === 'tour' ? heavy.size === ORDER.length : piece === 'sand') fail();
      else if (show === piece) { state = 'slow'; rest(); tell(); }
    },
    sound: false,
    film: false,
    hear: (energy, where, still) => { sound?.hear(energy, where, still); watch?.(still); },
    pluck: (x, hard) => sound?.pluck(x, hard),
    ring: (moment) => sound?.ring(moment),
  };
  w.happyWall = bridge;
  w.happyWallFetch = (file: string) => engineFetch(file);
  // 첫 사진은 지금 화면에 보이는 그 사진이어야 이어져 보인다
  const first = showing || queue[0];
  const ready = await pixels(first);
  if (!bridge.photo) { // 그 사이 보는 사람이 제 사진을 골랐으면 그 사진으로 시작한다
    bridge.photo = ready;
    current = first.key;
    next = queue.findIndex(p => p.key === first.key) + 1;
  }
  const Engine = await engineScript(WALL_ENGINE);
  const engine = new Engine({
    args: ['--audio-driver', 'Dummy'], canvas, canvasResizePolicy: 0, focusCanvas: false,
    executable: `${WALL_ENGINE}/wall`, mainPack: `${SCENE_BASE}/wall.pck`, unloadAfterInit: false,
    onPrint: () => {}, onPrintError: () => {},
  });
  title = document.title;
  await engine.startGame();
  canvas!.removeAttribute('tabindex'); // 엔진은 캔버스가 초점을 받게 해 두고 글쇠를 모두 삼킨다 — 탭 키가 벽에 갇히지 않게
  rename();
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
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;outline:none';
      canvas.addEventListener('webglcontextlost', () => { if (state !== 'dead') fail(); });
    }
    if (state !== 'dead') box.appendChild(canvas);
    tell();
    return () => {
      if (listener === onChange) listener = null;
      wall.sound(false);
      resting = true;
      rest();
      if (bridge) bridge.hands = '';
      if (canvas?.parentElement === box) canvas.remove();
    };
  },

  photos(list: WallPhoto[], onScreen: WallPhoto) {
    // 뒤늦게 온 목록은 처음부터 — 회원 사진이 앞에 있다
    if (list !== queue) next = 0;
    queue = list;
    longest = window.innerWidth < 768 ? 1280 : 1920;
    if (state === 'off') { showing = onScreen; current = onScreen.key; }
  },

  /**
   * 보는 사람이 고른 사진(목록 맨 앞)을 바로 건다 — 하던 것을 접고 이 사진으로 넘어간다.
   * 엔진이 아직 아무것도 안 걸었으면 true: 화면이 그림으로 먼저 보여 주고, 엔진도 이 사진으로 시작한다
   */
  hang(list: WallPhoto[]): boolean {
    queue = list;
    next = 0;
    if (!bridge || state === 'dead' || state === 'slow') return true;
    const turn = ++picks;
    const page = bridge;
    picking = true;
    void (async () => {
      const first = opened ? null : await pixels(list[0]).catch(() => null);
      if (turn !== picks) return;
      if (first && !opened) {
        page.photo = first;
        current = list[0].key;
        next = 1;
        picking = false;
        return;
      }
      const hung = await offer(true);
      if (turn !== picks) return;
      picking = false;
      if (!hung) offer();
    })();
    return !opened;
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

  pause(on: boolean) { resting = on; rest(); },

  /** 소리 켜기·끄기. 켤 때는 누른 그 순간에 불러야 브라우저가 소리를 내 준다 */
  sound(on: boolean) {
    if (!bridge || on === Boolean(sound)) return;
    bridge.sound = on || Boolean(watch);
    if (on) {
      sound = new WallSound();
      sound.hang(hanging);
      document.addEventListener('visibilitychange', rest);
      rest();
    } else {
      sound?.close();
      sound = null;
      document.removeEventListener('visibilitychange', rest);
    }
  },

  /** 걸 작품을 고른다. 엔진이 켜져 있으면 바뀌는 동안 같은 사진을 그림으로 덮어 둔다('loading') */
  show(piece: WallShow) {
    if (piece === show) return;
    show = piece;
    if (!bridge || state === 'dead') return;
    if (piece !== 'tour') bridge.first = piece;
    bridge.piece = piece;
    bridge.ask = true;
    state = piece !== 'tour' && heavy.has(piece) ? 'slow' : 'loading';
    rest();
    tell();
  },

  /** 다음 작품으로. 하던 것을 접고 사진이 또렷해지면 바꿔 건다 */
  next() { if (bridge && state === 'on') bridge.next = true; },

  /** 공연과 공연 사이에 또렷한 사진을 보여 주는 시간(초) */
  tempo(seconds: number) { tempo = seconds; if (bridge) bridge.tempo = seconds; },

  /** 영상을 찍을 수 있는 화면인가 */
  canFilm: () => state === 'on' && !watch && canFilm(),

  /**
   * 지금 걸린 작품이 내 사진을 보여 주는 모습을 영상 한 편으로 담는다. 내 사진이 또렷해지면 시작하고(onRoll),
   * 작품이 한 번 움직여 다시 또렷해지면 끝낸다. 사진이 한 장이면 그 사진이 흩어졌다가 돌아온다
   */
  async film(mine: WallPhoto[], onRoll: () => void, stop: AbortSignal): Promise<File> {
    if (!bridge || !canvas || !wall.canFilm()) throw new Error('busy');
    const page = bridge;
    const camera = new WallCamera(canvas);
    let still = 0;
    const looks = new Set<() => void>();
    /** 조건이 맞는 첫 프레임까지 기다린다. late = 너무 오래 걸릴 때 그만두지 않고 넘어간다 */
    const until = (ok: () => boolean, most: number, late = false) => new Promise<void>((go, no) => {
      const from = performance.now();
      const look = () => {
        const over = performance.now() - from > most;
        if (stop.aborted || state !== 'on') no(new Error('stopped'));
        else if (ok() || (over && late)) go();
        else if (over) no(new Error('late'));
        else return;
        looks.delete(look);
        stop.removeEventListener('abort', look);
      };
      looks.add(look);
      stop.addEventListener('abort', look);
      if (stop.aborted) look();
    });
    const onMine = () => mine.some(p => p.key === current);
    watch = (now) => { still = now; camera.shoot(); Array.from(looks, (look) => look()); };
    const clock = setInterval(() => Array.from(looks, (look) => look()), 500); // 벽이 멈춰 프레임이 안 와도 끝없이 기다리지 않게
    page.sound = true; // 엔진이 또렷함을 매 프레임 알려 준다
    page.film = true;
    page.tempo = 6; // 찍을 채비를 하는 동안 또렷한 사진이 머문다
    try {
      if (!onMine()) wall.hang(queue);
      await until(onMine, 30000);
      const behind = await pixels(mine.find(p => p.key !== current) || mine[0]);
      await until(() => still >= 1 && onMine(), 30000);
      picking = true;
      page.photo = behind;
      page.piece = hanging;
      page.ask = true; // 이 작품을 처음부터 다시
      camera.start(sound?.tap());
      onRoll();
      const before = turns;
      await until(() => turns > before && still >= 1, 30000, true);
      const from = performance.now();
      await until(() => performance.now() - from > 1200, 3000, true);
      return await camera.stop(hanging);
    } finally {
      clearInterval(clock);
      camera.close();
      watch = null;
      picking = false;
      page.sound = Boolean(sound);
      page.film = false;
      page.tempo = tempo;
      page.piece = show;
      page.ask = true;
      if (state === 'on') offer();
    }
  },

  /** 벽 위의 손들. "이름,x,y,누르는 중(0·1)[,m];" — m은 방금 움직였다는 표시로, 엔진이 읽고 지운다. moved = 이번에 움직인 손 */
  hands(all: Map<number, WallHand>, moved?: number) {
    if (!bridge) return;
    if (!unread()) fresh.clear();
    if (moved !== undefined) fresh.add(moved);
    bridge.hands = Array.from(all, ([id, h]) => `p${id},${h.x.toFixed(4)},${h.y.toFixed(4)},${h.down ? 1 : 0}${fresh.has(id) ? ',m' : ''};`).join('');
  },

  /** 엔진이 지금 적힌 손을 읽은 뒤에 부른다 — 아주 빠르게 톡 쳐도 엔진이 한 번은 보게. 오래 걸리면 그냥 부른다 */
  seen(then: () => void) {
    const from = performance.now();
    const look = () => { if (!unread() || performance.now() - from > 300) then(); else requestAnimationFrame(look); };
    look();
  },
};
