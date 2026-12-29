import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { photoApi } from '../../services/api';
import { COLORS } from '../../constants/colors';
import PhotoModal from '../photo/PhotoModal';
import WallEyeButton, { type EyeStep } from './WallEyeButton';
import WallTiltButton, { type TiltStep } from './WallTiltButton';
import WallMine, { type FilmStep } from './WallMine';
import WallTorch, { type Torch } from './WallTorch';
import WallFloor from './WallFloor';
import { basePhotos, pickWallPhotos, type WallPhoto } from '../../utils/wallPhotos';
import { morph } from '../../utils/morph';
import { cropLoss, forget, refit } from '../../utils/myWallPhotos';
import { wall, wallCanRun, type WallHand, type WallState } from '../../utils/wallEngine';
import { playKeys } from '../../utils/wallKeys';
import type { SeenHand } from '../../utils/wallEye';
import type { Roll } from '../../utils/wallTilt';
import { WALL_PIECES, type WallShow } from '../../utils/wallPieces';

/**
 * 첫 화면 전시장 — 만지면 다음 사진이 되는 사진 벽 (DESIGN_PROMPT_home-exhibition-wall.md, DESIGN_PROMPT_wall-works.md).
 * 로그인 없이 누구나 본다. 먼저 사진 한 장이 그냥 보이고, 엔진이 준비되면 같은 자리에서 이어진다.
 * full = 전시 모드(happiness.io.kr로 들어오면 처음 보이는 화면, pages/ShowPage) — 화면을 채우고 아래 한 줄에서 앱으로 넘어간다.
 * piece = 걸 작품. 정하지 않으면 작품들을 차례로 바꿔 건다. 정하면 아래 줄에서 다른 작품으로 옮겨 갈 수 있다(pages/WallPiecePage).
 * 만지지 않으면 벽이 스스로 공연한다(DESIGN_PROMPT_first-screen-show.md). 손을 대면 비켜 주고, 손을 멈추면 사진이 또렷해진다.
 * 벽 위에는 글자를 올리지 않는다(사진에 집중 — 사용자 요청 12-23). 제목·작가는 벽 아래 한 줄.
 */
/** 회원 사진을 기다리는 시간. 넘으면 기본 그림부터 — 어두운 화면으로 오래 두지 않는다 */
const WAIT_API = 800;
/** 사진만 보여 주는 기기에서 다음 사진까지. 움직임 줄이기를 켰으면 더 천천히 */
const NEXT_STILL = 9000;
const NEXT_CALM = 24000;
/** 공연과 공연 사이에 또렷한 사진을 보여 주는 시간(초) — 첫 화면 / 작품 하나 / 둘러보기 맨 위 짧은 벽 */
const TEMPO = { show: 1.2, one: 5, short: 12 };
const ASK_AGAIN = [8000, 15000, 30000, 60000];

// 다른 화면에 다녀와도 같은 사진들로 이어 간다. ratio는 어떤 모양의 벽에 맞춰 골랐는지
let kept: { ratio: number; list: WallPhoto[] } | null = null;
// 목록에 오른 적이 있는 사진. 목록이 새로 와도 지금 걸린 사진은 다음으로 넘어갈 때까지 그대로 둔다
const known = new Map<string, WallPhoto>();
// 서버가 준 사진들. 답을 받기 전이면(기본 그림만 걸어 둔 상태) 다시 물어본다
let found: any[] = [];
let answered = false;
// 보는 사람이 고른 사진. 이 창에만 있고 서버로 보내지 않는다. 걸려 있는 동안에는 이 사진들만 건다
let mine: WallPhoto[] = [];
/** 벽 모양이 이보다 많이 달라지면 내 사진을 다시 맞춘다 */
const RESHAPE = 0.1;
/** 카메라가 좇는 손 둘의 번호(손가락·마우스 번호는 0부터) */
const EYES = [-1, -2];
/** 기울여 만지기의 구슬 — 이것도 벽에는 손 하나다 */
const MARBLE = -3;
const MARBLE_SIZE = 18;
// 시작 조명은 들어온 뒤 한 번만
let lit = false;

/** leaving = 뗐지만 엔진이 아직 못 본 손. up = 단추만 뗀 마우스, gone = 벽을 떠난 손 */
type Hand = WallHand & { leaving?: 'up' | 'gone' };
const shape = (box: HTMLElement | null) => (box ? box.clientWidth / Math.max(1, box.clientHeight) : 1.6);
function choose(ratio: number): WallPhoto[] {
  kept = { ratio, list: mine.length ? mine : pickWallPhotos(found, ratio) };
  kept.list.forEach(p => known.set(p.key, p));
  return kept.list;
}
const calmMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

type Props = { full?: boolean; piece?: WallShow; leave?: string; onLeave?: () => void };

export default function ExhibitionWall({ full = false, piece = 'tour', leave = '해피니스 둘러보기', onLeave }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [photos, setPhotos] = useState<WallPhoto[]>(kept?.list || []);
  const [key, setKey] = useState<string | null>(wall.current());
  const [engine, setEngine] = useState<WallState>(wall.state());
  const [hanging, setHanging] = useState(piece);
  const [still] = useState(() => wall.state() === 'dead' || !wallCanRun());
  const [loaded, setLoaded] = useState<string | null>(null);
  const [under, setUnder] = useState<WallPhoto | null>(null);
  const [lamp, setLamp] = useState(() => full && !lit && wall.state() === 'off');
  const [big, setBig] = useState(false);
  const [ran, setRan] = useState(wall.state() === 'on');
  const [sound, setSound] = useState(false);
  const [open, setOpen] = useState<any>(null);
  const [film, setFilm] = useState<FilmStep>(null);
  const [eye, setEye] = useState<EyeStep>('off');
  const [tilt, setTilt] = useState<TiltStep>('off');
  const marble = useRef<HTMLSpanElement>(null);
  const [preview, setPreview] = useState(false);
  // 이 벽이 켜지기 전에 들어왔으면 첫 사진을 어둠에서 밝힌다
  const [dawn] = useState(() => wall.state() === 'off');
  const hands = useRef(new Map<number, Hand>());
  const nav = useRef<HTMLElement>(null);
  const torch = useRef<Torch>(null);
  const [waiting, setWaiting] = useState(false);
  /** 자판이 있을 법한 기기 */
  const [board] = useState(() => Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches));
  const closeRef = useRef<HTMLButtonElement>(null);
  const bigRef = useRef<HTMLButtonElement>(null);
  const wasBig = useRef(false);
  const inView = useRef(true);
  const covered = useRef(false);
  const filming = useRef(false);
  filming.current = Boolean(film);

  const now = known.get(key) || photos[0] || null;
  const running = engine === 'on';
  const noEngine = still || engine === 'dead';
  // 엔진은 되지만 이 작품만 버거운 기기에서도 사진만 보여 준다
  const stillOnly = noEngine || engine === 'slow';

  // 사진 목록 — 서버가 늦거나 잠들어 있으면(무료 서버는 깨는 데 1~2분) 기본 그림을 먼저 걸고, 깰 때까지 다시 물어본다
  useEffect(() => {
    if (answered) return undefined;
    let alive = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const base = () => { if (alive && !kept) setPhotos(choose(shape(boxRef.current))); };
    // 기다리는 동안 미리 받아 두어 걸자마자 보이게
    if (!kept) { const ahead = new Image(); ahead.crossOrigin = 'anonymous'; ahead.src = basePhotos(shape(boxRef.current))[0].src; }
    const timer = setTimeout(base, WAIT_API);
    const ask = (tries: number) => {
      photoApi.search({ page: 0, size: 60 })
        .then((res: any) => {
          if (!alive) return;
          clearTimeout(timer);
          answered = true;
          found = Array.isArray(res?.data) ? res.data : [];
          setPhotos(choose(shape(boxRef.current)));
        })
        .catch(() => {
          base();
          if (alive && tries < ASK_AGAIN.length) again = setTimeout(() => ask(tries + 1), ASK_AGAIN[tries]);
        });
    };
    ask(0);
    return () => { alive = false; clearTimeout(timer); clearTimeout(again); };
  }, []);

  // 휴대폰을 눕히거나, 세로로 긴 첫 화면에서 낮은 둘러보기 벽으로 옮겨 오면 그 모양에 맞는 사진으로 다시 고른다
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    // 내 사진은 벽 모양에 맞춰 만들어 둔 것이라 조금만 달라져도 잘린다 — 창 크기가 멈추면 다시 만들어 건다
    const again = async () => {
      if (filming.current) { timer = setTimeout(again, 1000); return; }
      const old = mine;
      const list = await refit(old, shape(box));
      if (mine === old && box.isConnected) { forget(old, list); hang.current(list); } else forget(list, mine);
    };
    const ro = new ResizeObserver(() => {
      if (!kept) return;
      if (!mine.length) { if (kept.ratio >= 1 !== shape(box) >= 1) setPhotos(choose(shape(box))); return; }
      clearTimeout(timer);
      if (cropLoss(kept.ratio, shape(box)) > RESHAPE) timer = setTimeout(again, 250);
    });
    ro.observe(box);
    return () => { clearTimeout(timer); ro.disconnect(); };
  }, []);

  // 못 불러온 사진은 목록에서 뺀다
  const drop = (p: WallPhoto) => {
    if (p.photo) found = found.filter(q => q.id !== p.photo.id);
    mine = mine.filter(q => q.key !== p.key);
    const rest = photos.filter(q => q.key !== p.key);
    const list = rest.length || !p.photo ? rest : basePhotos(shape(boxRef.current));
    if (kept) kept.list = list;
    known.delete(p.key);
    setKey(null);
    setPhotos(list);
  };

  useEffect(() => {
    if (!photos.length || !now) return;
    // 뒤늦게 목록이 바뀌어도 지금 보이는 사진은 그대로 두고 다음부터 새 목록으로
    setKey(now.key);
    wall.photos(photos, now);
  }, [photos]);

  // 엔진 붙이기 · 크기 · 화면 밖에서는 쉬기
  useEffect(() => {
    const box = boxRef.current;
    if (!box || noEngine) return undefined;
    const detach = wall.attach(box, (s, k, p) => { setEngine(s); setHanging(p); if (s === 'on') setRan(true); if (k) setKey(k); });
    const fit = () => wall.size(box.clientWidth, box.clientHeight);
    fit();
    // 다른 화면에서 옮겨 온 벽이 첫 순간부터 그려지게 — 정말 보이는지는 바로 아래에서 다시 본다
    wall.pause(covered.current);
    // 창 크기를 끄는 동안에는 늘여 보여 주다가 멈추면 한 번만 다시 만든다(알갱이를 새로 까는 일이 무겁다)
    let timer: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(fit, 120); });
    ro.observe(box);
    const io = new IntersectionObserver(([e]) => { inView.current = e.isIntersecting; wall.pause(!e.isIntersecting || covered.current); }, { threshold: 0.05 });
    io.observe(box);
    return () => {
      clearTimeout(timer); ro.disconnect(); io.disconnect();
      hands.current.clear(); // 뒤따라 멈추는 카메라·기울이기·자판이 옛 손을 다시 적지 않게
      detach();
    };
  }, [noEngine]);

  useEffect(() => {
    wall.show(piece);
    wall.tempo(!full ? TEMPO.short : piece === 'tour' ? TEMPO.show : TEMPO.one);
  }, [piece, full]);

  useEffect(() => { if (full) lit = true; }, [full]);

  // 휴대폰에서는 작품 이름 줄이 옆으로 밀린다 — 지금 작품이 가운데 오게
  useEffect(() => {
    const el = nav.current;
    const here = el?.querySelector<HTMLElement>('[aria-current]');
    if (!el || !here) return;
    const a = el.getBoundingClientRect();
    const b = here.getBoundingClientRect();
    el.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
  }, [piece]);

  // 사진 창이나 영상 창이 벽을 덮고 있는 동안에도 쉰다
  useEffect(() => {
    covered.current = Boolean(open) || preview;
    wall.pause(!inView.current || covered.current);
  }, [open, preview]);

  // 사진이 먼저 보인 다음, 브라우저가 한가할 때 엔진을 받는다
  useEffect(() => {
    if (stillOnly || !loaded || engine !== 'off') return undefined;
    const w = window as any;
    const id = w.requestIdleCallback ? w.requestIdleCallback(() => wall.start(), { timeout: 3000 }) : setTimeout(() => wall.start(), 800);
    return () => { if (w.cancelIdleCallback) w.cancelIdleCallback(id); else clearTimeout(id); };
  }, [stillOnly, loaded, engine]);

  // 엔진을 받는 데 오래 걸리면 그동안 할 수 있는 일을 알려 준다
  useEffect(() => {
    setWaiting(false);
    if (stillOnly || running || !loaded || calmMotion()) return undefined;
    const t = setTimeout(() => setWaiting(true), 1600);
    return () => clearTimeout(t);
  }, [stillOnly, running, loaded]);

  // 엔진을 쓰지 않는 기기에서는 사진만 천천히 바꾼다(누르면 바로 다음). 앞 사진은 새 사진이 다 밝아질 때까지 아래에 둔다
  const next = () => {
    setUnder(now);
    setKey(photos[(photos.findIndex(p => p.key === now?.key) + 1) % photos.length].key);
  };
  useEffect(() => {
    if (!stillOnly || photos.length < 2) return undefined;
    const t = setInterval(next, calmMotion() ? NEXT_CALM : NEXT_STILL);
    return () => clearInterval(t);
  }, [stillOnly, photos, key]);

  // 크게 보기
  useEffect(() => {
    if (!big) {
      if (wasBig.current) bigRef.current?.focus();
      wasBig.current = false;
      return undefined;
    }
    wasBig.current = true;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') morph(() => setBig(false));
      if (e.key === 'Tab') { e.preventDefault(); closeRef.current?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = before; };
  }, [big]);

  const move = useCallback((e: React.PointerEvent) => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return;
    const leaving = e.type === 'pointerdown' ? undefined : hands.current.get(e.pointerId)?.leaving;
    hands.current.set(e.pointerId, {
      x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, down: (e.buttons & 1) === 1 || Boolean(leaving), leaving,
    });
    wall.hands(hands.current, e.pointerId);
    // 벽이 켜지기 전에는 불빛이 손을 따라간다. 짧은 벽에서 손가락은 화면을 굴리는 중일 수 있어 뺀다
    if (torch.current && (e.pointerType === 'mouse' || full || big) && !calmMotion()) {
      torch.current.shine(e.clientX - r.left, e.clientY - r.top, r.width, r.height, (e.buttons & 1) === 1);
    }
  }, [full, big]);
  // 카메라가 본 손 — 마우스·손가락과 함께 벽을 만진다
  const see = useCallback((list: SeenHand[]) => {
    EYES.forEach(id => { if (!list.some(h => h.id === id)) hands.current.delete(id); });
    list.forEach(h => hands.current.set(h.id, { x: h.x, y: h.y, down: false }));
    wall.hands(hands.current);
    list.forEach(h => wall.hands(hands.current, h.id));
  }, []);

  // 휴대폰을 기울이면 구르는 구슬. 구르는 동안만 보이고, 멈추면 손도 구슬도 사라져 사진만 남는다
  const boxSize = useCallback((): [number, number] => [boxRef.current?.clientWidth || 1, boxRef.current?.clientHeight || 1], []);
  const roll = useCallback((at: Roll | null) => {
    const m = marble.current;
    if (!at) {
      hands.current.delete(MARBLE);
      wall.hands(hands.current);
      if (m) m.style.opacity = '0';
      return;
    }
    hands.current.set(MARBLE, { x: at.x, y: at.y, down: false });
    wall.hands(hands.current, MARBLE);
    if (!m) return;
    const [w, h] = boxSize();
    m.style.transform = `translate(${(at.x * w - MARBLE_SIZE / 2).toFixed(1)}px, ${(at.y * h - MARBLE_SIZE / 2).toFixed(1)}px)`;
    m.style.opacity = '1';
  }, [boxSize]);
  // 엔진이 누른 것을 한 번은 본 뒤에 뗀다
  const letGo = useCallback((id: number, how: 'up' | 'gone') => {
    const hand = hands.current.get(id);
    if (!hand) return;
    hand.leaving = how;
    wall.seen(() => {
      const last = hands.current.get(id);
      if (!last?.leaving) return;
      if (last.leaving === 'gone') hands.current.delete(id);
      else hands.current.set(id, { x: last.x, y: last.y, down: false });
      wall.hands(hands.current);
    });
  }, []);
  const lift = useCallback((e: React.PointerEvent, how: 'up' | 'gone') => {
    if (how === 'gone') torch.current?.out();
    letGo(e.pointerId, how);
  }, [letGo]);

  // 자판으로 만지기 — 글쇠의 자리가 벽의 자리다. 벽이 화면을 채웠을 때만 되고, 사진 창이나 미리보기가 떠 있으면 쉰다
  const typing = running && (full || big) && !open && !preview;
  useEffect(() => {
    if (!typing) return undefined;
    return playKeys((id, at) => {
      if (!at) { letGo(id, 'gone'); return; }
      hands.current.set(id, { ...at, down: true });
      wall.hands(hands.current, id);
    });
  }, [typing, letGo]);

  // 내 사진 걸기. 빈 목록이면 내리고 원래 사진으로 돌아간다
  const hang = useRef<(list: WallPhoto[]) => void>(() => {});
  const hangMine = hang.current = (list: WallPhoto[]) => {
    mine = list;
    const all = choose(shape(boxRef.current));
    if (wall.hang(all)) { setUnder(now); setKey(all[0].key); }
    setPhotos(all);
  };

  const work = running ? WALL_PIECES.find(p => p.key === hanging) : undefined;
  const hint = work ? (board && full && work.keys) || work.hint : stillOnly && photos.length > 1 ? '누르면 다음 사진' : waiting ? '손을 움직이면 불빛이 따라와요' : null;
  const tip = film ? '벽을 만지면 함께 담겨요' : tilt !== 'off' ? (tilt === 'on' ? '휴대폰을 기울이면 구슬이 굴러가요' : '기울기를 읽도록 허용하면 시작돼요') : eye !== 'off' ? (eye === 'on' ? '카메라 앞에서 손을 크게 흔들어 보세요. 영상은 남기지 않아요'
    : '카메라를 허용하면 움직임만 읽어요. 영상은 저장하지도 보내지도 않아요') : hint && <span key={work?.key || 'still'} className="xw-say">{work && piece === 'tour' && <b>{work.title}</b>}{hint}</span>;
  // 지금 보이는 사진 아래에 앞 사진을 잠깐 둔다(엔진이 없는 기기에서 겹쳐 넘어가게)
  const stills = now ? (under && under.key !== now.key ? [under, now] : [now]) : [];
  const ink = full ? COLORS.darkAccent : COLORS.text;
  const caption = film ? (
      <span role="status" className="xw-film" style={{ fontWeight: 700, color: ink }}>{film === 'wait' ? '찍을 준비 중' : '영상에 담는 중'}</span>
    ) : now?.photo ? (
      <button type="button" className="xw-link" onClick={() => setOpen(now.photo)}>
        <span className="xw-title" style={{ fontWeight: 700, color: ink }}>{now.title}</span>{now.by && ` · ${now.by}`}
      </button>
    ) : now && <span><span style={{ fontWeight: 700, color: ink }}>{now.title}</span>{now.by && ` · ${now.by}`}</span>;

  return (
    <section aria-label="전시장" className={full ? 'xw-full' : undefined} style={{ background: full ? COLORS.darkBg : COLORS.bg }}>
      <style>{`
        .xw-box { position: relative; width: 100%; overflow: hidden; background: ${COLORS.darkBg}; touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; view-transition-name: happy-wall; }
        ::view-transition-group(happy-wall) { animation-duration: .6s; animation-timing-function: cubic-bezier(.2, .8, .2, 1); }
        ::view-transition-old(happy-wall), ::view-transition-new(happy-wall) { width: 100%; height: 100%; object-fit: cover; }
        .xw-short { height: calc(var(--app-vh) * 0.5); min-height: 260px; max-height: 620px; }
        @media (max-width: 767px) { .xw-short { height: calc(var(--app-vh) * 0.42); } }
        .xw-big { position: fixed; inset: 0; z-index: 1002; height: auto; min-height: 0; max-height: none; touch-action: none; }
        .xw-full { position: fixed; inset: 0; display: flex; flex-direction: column; }
        .xw-full .xw-rest { flex: 1; min-height: 0; }
        .xw-full .xw-box { touch-action: none; }
        .xw-full .xw-link:focus-visible, .xw-go:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: 2px; }
        .xw-bar { position: relative; isolation: isolate; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 16px; }
        .xw-bar.xw-pick { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); }
        /* 바닥에 비친 벽: 벽에 붙은 곳만 밝고 글자 자리부터는 흐리다. 흰 사진이 비쳐도 아래 글자(textHint)의 대비가 4.5:1을 넘는다 */
        .xw-floor { position: absolute; inset: 0; z-index: -1; pointer-events: none; -webkit-mask-image: linear-gradient(rgba(0, 0, 0, .7), rgba(0, 0, 0, .24) 14px, rgba(0, 0, 0, .07)); mask-image: linear-gradient(rgba(0, 0, 0, .7), rgba(0, 0, 0, .24) 14px, rgba(0, 0, 0, .07)); }
        .xw-floor canvas { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; transition: opacity 1.2s ease; }
        .xw-floor canvas.on { opacity: 1; }
        .xw-pieces { display: flex; justify-content: center; gap: 4px; }
        .xw-pieces a { min-height: 44px; padding: 0 14px; border-radius: 999px; display: inline-flex; align-items: center; color: ${COLORS.textHint}; font-size: 14px; font-weight: 700; text-decoration: none; }
        .xw-pieces a:hover { color: ${COLORS.darkText}; }
        .xw-pieces a[aria-current] { background: ${COLORS.darkElevated}; color: ${COLORS.darkAccent}; }
        .xw-pieces a:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: -2px; }
        .xw-out { display: flex; align-items: center; justify-content: flex-end; gap: 16px; }
        .xw-sound { width: 44px; height: 44px; margin-right: -8px; padding: 0; border: none; border-radius: 22px; background: none; color: ${COLORS.textHint}; display: grid; place-items: center; cursor: pointer; }
        .xw-sound:hover, .xw-sound.on { color: ${COLORS.darkAccent}; }
        .xw-sound:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: -2px; }
        .xw-sound.wide { width: auto; padding: 0 8px; border-radius: 22px; grid-auto-flow: column; gap: 6px; font: inherit; font-size: 14px; font-weight: 600; white-space: nowrap; }
        .xw-film::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 7px; border-radius: 4px; background: ${COLORS.danger}; animation: xwBlink 1.4s ease-in-out infinite; }
        @keyframes xwBlink { 50% { opacity: .25; } }
        .xw-next { min-height: 44px; padding: 0 4px; border: none; border-radius: 22px; background: none; color: ${COLORS.textHint}; display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 14px; font-weight: 700; white-space: nowrap; cursor: pointer; }
        .xw-next:hover { color: ${COLORS.darkAccent}; }
        .xw-next:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: -2px; }
        .xw-next svg { transition: transform .16s ease; }
        .xw-next:active svg { transform: translateX(3px); }
        .xw-tip { white-space: nowrap; }
        .xw-tip-low { display: none; }
        .xw-say { animation: xwIn .5s ease both; }
        .xw-say b { margin-right: 8px; color: ${COLORS.darkText}; }
        /* 작품 이름이 열셋이라 웬만한 노트북에서는 한 줄에 다 안 들어간다 — 이름을 윗줄로 */
        @media (max-width: 1599px) {
          .xw-bar.xw-pick { grid-template-columns: minmax(0, 1fr) auto; }
          .xw-pieces { grid-column: 1 / -1; grid-row: 1; }
        }
        @media (max-width: 1099px) { .xw-sound.wide { width: 44px; padding: 0; } .xw-sound.wide span { display: none; } }
        @media (max-width: 767px) {
          /* 휴대폰은 두 줄 — 윗줄에 사진과 작품 이름, 아랫줄에 단추 */
          .xw-bar, .xw-bar.xw-pick { grid-template-columns: minmax(0, 1fr); }
          .xw-now { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 36px; }
          .xw-now > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
          .xw-now .xw-tip-low { display: block; flex: none; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
          .xw-out .xw-tip, .xw-next span, .xw-long { display: none; }
          .xw-out { gap: 2px; justify-content: flex-start; margin-left: -10px; }
          .xw-out > .xw-next, .xw-out > .xw-go { margin-left: auto; }
          .xw-out > .xw-next + .xw-go { margin-left: 6px; }
          .xw-sound { width: 42px; margin-right: 0; }
          .xw-sound.wide { width: auto; padding: 0 10px; }
          .xw-sound.wide span { display: inline; }
          .xw-next { width: 42px; padding: 0; justify-content: center; }
          .xw-full .xw-link { min-height: 36px; padding: 4px 0; }
          .xw-pieces { justify-content: flex-start; gap: 0; margin: 0 -16px; padding: 0 16px; overflow-x: auto; scrollbar-width: none; }
          .xw-pieces::-webkit-scrollbar { display: none; }
          .xw-pieces a { flex: none; padding: 0 12px; white-space: nowrap; }
        }
        @media (max-width: 349px) { .xw-sound.wide { width: 42px; padding: 0; } .xw-sound.wide span { display: none; } }
        .xw-go:hover { opacity: .88; }
        .xw-still { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0; }
        .xw-still.on { opacity: 1; }
        .xw-still.in { animation: xwIn .9s ease both; }
        /* 사진이 오기 전에는 작은 불빛 하나만 켜 두고, 사진이 오면 그 불빛이 벽 끝까지 열린다 */
        .xw-lamp { position: absolute; z-index: 1; inset: -45%; pointer-events: none; will-change: transform, opacity; background: radial-gradient(closest-side, ${COLORS.darkAccent}1f, ${COLORS.darkAccent}0a 18%, transparent 38%); animation: xwGlow 1.4s ease-out both; }
        .xw-lamp.open { background: radial-gradient(closest-side, ${COLORS.darkAccent}1f, ${COLORS.darkAccent}0a 18%, transparent 38%), radial-gradient(closest-side, transparent 16%, ${COLORS.darkBg}b8 46%, ${COLORS.darkBg} 74%); animation: xwLamp 2.8s cubic-bezier(.3, .1, .2, 1) both; }
        @keyframes xwGlow { 0% { transform: scale(.5); opacity: 0; } 10% { opacity: .7; } 16% { opacity: .2; } 28% { opacity: .9; } 100% { transform: scale(.72); opacity: 1; } }
        @keyframes xwLamp { 0% { transform: scale(.72); opacity: 1; } 45% { opacity: 1; } 100% { transform: scale(2.1); opacity: 0; } }
        @keyframes xwIn { from { opacity: 0; } to { opacity: 1; } }
        .xw-link { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: none; border: none; padding: 8px 0; min-height: 44px; font: inherit; color: inherit; cursor: pointer; text-align: left; }
        .xw-link:hover .xw-title { text-decoration: underline; text-underline-offset: 3px; }
        .xw-link:focus-visible, .xw-more:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; border-radius: 6px; }
        .xw-close:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: 2px; }
        .xw-more:hover { background: ${COLORS.primaryTonal} !important; }
        @media (prefers-reduced-motion: reduce) {
          .xw-still.in { animation: none; opacity: 1; }
          .xw-say { animation: none; }
          .xw-lamp { display: none; }
          .xw-floor canvas { transition: none; }
          .xw-film::before { animation: none; }
        }
      `}</style>

      <div className={full ? 'xw-rest' : 'xw-short'}>
        <div ref={boxRef} className={`xw-box ${big ? 'xw-big' : ''}`} style={big ? undefined : { height: '100%' }}
          onPointerDown={move} onPointerMove={move} onPointerUp={e => lift(e, e.pointerType === 'mouse' ? 'up' : 'gone')}
          onPointerCancel={e => lift(e, 'gone')} onPointerLeave={e => lift(e, 'gone')}
          onContextMenu={e => { if ((e.nativeEvent as PointerEvent).pointerType === 'touch') e.preventDefault(); }}
          onClick={stillOnly && photos.length > 1 ? next : undefined}>
          {!running && stills.map(p => (p === now ? (
            // 사파리는 src가 들어오는 순간 받기 시작한다 — 받는 방법(crossOrigin·fetchPriority)을 먼저 적는다
            <img key={p.key} className={`xw-still ${!dawn && !under ? 'on' : loaded === p.key ? 'in' : ''}`}
              crossOrigin="anonymous" fetchPriority="high" src={p.src} alt={`${p.title}${p.by ? `, ${p.by}` : ''}`} draggable={false}
              onLoad={() => setLoaded(p.key)} onAnimationEnd={() => setUnder(null)}
              onError={() => drop(p)} />
          ) : (
            <img key={p.key} className="xw-still on" crossOrigin="anonymous" src={p.src} alt="" draggable={false} />
          )))}
          {lamp && <span className={`xw-lamp ${loaded ? 'open' : ''}`} aria-hidden="true" onAnimationEnd={() => { if (loaded) setLamp(false); }} />}
          <WallTorch ref={torch} on={!running} />
          {tilt !== 'off' && <span ref={marble} aria-hidden="true" data-marble="" style={{
            position: 'absolute', left: 0, top: 0, zIndex: 2, width: MARBLE_SIZE, height: MARBLE_SIZE, borderRadius: '50%', background: COLORS.darkAccent,
            boxShadow: '0 2px 8px rgba(0,0,0,0.12)', opacity: 0, transition: 'opacity .35s ease', pointerEvents: 'none', willChange: 'transform, opacity',
          }} />}
          {big && (
            <button ref={closeRef} type="button" className="xw-close" onClick={e => { e.stopPropagation(); morph(() => setBig(false)); }} aria-label="전시장 작게 보기"
              onPointerDown={e => e.stopPropagation()}
              style={{
                position: 'absolute', zIndex: 2, top: 'calc(14px + env(safe-area-inset-top, 0px))', right: 'calc(14px + env(safe-area-inset-right, 0px))',
                width: 44, height: 44, borderRadius: 22, border: 'none', cursor: 'pointer', fontSize: 18,
                background: COLORS.darkSurface, color: COLORS.darkAccent, opacity: 0.8,
              }}>✕</button>
          )}
        </div>
      </div>

      {full ? (
        <div className={`xw-bar ${piece === 'tour' ? '' : 'xw-pick'}`} style={{
          minHeight: 68, fontSize: 13, color: COLORS.textHint,
          padding: '4px calc(16px + env(safe-area-inset-right, 0px)) calc(4px + env(safe-area-inset-bottom, 0px)) calc(16px + env(safe-area-inset-left, 0px))',
        }}>
          <WallFloor src={now?.src} />
          <div className="xw-now" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {caption}
            <span className="xw-tip-low">{tip}</span>
          </div>
          {piece !== 'tour' && (
            <nav ref={nav} className="xw-pieces" aria-label="벽 작품">
              {WALL_PIECES.map(p => (
                <Link key={p.key} to={`/exhibitions/wall/${p.key}`} replace aria-current={p.key === piece ? 'page' : undefined}>{p.title}</Link>
              ))}
            </nav>
          )}
          <div className="xw-out">
            <span className="xw-tip">{tip}</span>
            {!film && ran && !stillOnly && (
              <button type="button" className={`xw-sound ${sound ? 'on' : ''}`} onClick={() => { wall.sound(!sound); setSound(!sound); }}
                aria-label={sound ? '소리 끄기' : '소리 켜기'} title={sound ? '소리 끄기' : '소리 켜기'}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
                  <path d={sound ? 'M15.5 9.2a4 4 0 0 1 0 5.6M18 6.7a7.5 7.5 0 0 1 0 10.6' : 'm15.8 9.5 5 5m0-5-5 5'} />
                </svg>
              </button>
            )}
            {ran && !stillOnly && <WallEyeButton step={eye} onStep={setEye} onHands={see} />}
            {ran && !stillOnly && <WallTiltButton step={tilt} onStep={setTilt} size={boxSize} onRoll={roll} />}
            {(ran || stillOnly) && (
              <WallMine hung={mine} film={film} onHang={hangMine} onFilm={setFilm} onCover={setPreview} label={piece === 'tour'}
                ratio={() => shape(boxRef.current)} />
            )}
            {!film && piece === 'tour' && (running || (stillOnly && photos.length > 1)) && (
              <button type="button" className="xw-next" onClick={stillOnly ? next : () => wall.next()}
                aria-label={stillOnly ? '다음 사진' : '다음 작품'} title={stillOnly ? '다음 사진' : '다음 작품'}>
                <span>{stillOnly ? '다음 사진' : '다음 작품'}</span>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h13M12.5 6l6 6-6 6" />
                </svg>
              </button>
            )}
            {!film && <button type="button" className="xw-go" onClick={onLeave} aria-label={leave} style={{
              minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', cursor: 'pointer',
              background: COLORS.darkAccent, color: COLORS.darkOnAccent, fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap',
            }}>{leave.includes(' ') && <span className="xw-long">{leave.split(' ')[0]}&nbsp;</span>}{leave.split(' ').pop()}</button>}
          </div>
        </div>
      ) : (
      <div style={{
        maxWidth: 1200, margin: '0 auto', padding: '6px 16px 0', minHeight: 50, display: 'flex', alignItems: 'center', gap: 12,
        justifyContent: 'space-between', fontSize: 13, color: COLORS.textSecondary,
      }}>
        <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{caption}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
          {hint && <span className="xw-hint">{hint}</span>}
          <button ref={bigRef} type="button" className="xw-more" onClick={() => morph(() => setBig(true))} style={{
            minHeight: 36, padding: '0 14px', borderRadius: 999, border: 'none', cursor: 'pointer',
            background: COLORS.fill, color: COLORS.text, fontSize: 13, fontWeight: 700,
          }}>크게 보기</button>
        </div>
      </div>
      )}
      {open && <PhotoModal photo={open} onClose={() => setOpen(null)} onUpdated={() => {}} />}
    </section>
  );
}
