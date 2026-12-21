import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { GalleryAvatar, GalleryPoint, PhotoResponse, PublicGallery } from '@happiness/api-contract';
import { COLORS } from '../constants/colors';
import { galleryApi } from '../services/galleryApi';
import { applyPageMeta } from '../utils/pageMeta';
import PhotoModal from '../components/photo/PhotoModal';
import PixelRoom, { type RoomController } from '../components/pixel/PixelRoom';
import { frameAt, isPhotoFrame, nextInTour, npcSpot, readAvatar, readMyAvatar, readStamps, solidSet, standOf, tourOrder, walkable, writeMyAvatar, writeStamps } from '../components/pixel/galleryLogic';
import GalleryMap, { MAP_COLORS } from '../components/pixel/GalleryMap';
import { useRoomKeys } from '../components/pixel/useRoomKeys';
import AvatarPreview from '../components/pixel/AvatarPreview';
import AvatarPicker, { avatarLabel } from '../components/pixel/AvatarPicker';
import BottomSheet from '../components/common/BottomSheet';
import { drawHappy } from '../components/pixel/pixelArt';
import { CheckMark } from '../components/common/SuccessCheck';
import { toast } from '../utils/toast';

/**
 * 픽셀 전시장 둘러보기 (/portfolio/:profileName/gallery, 공개·Standalone) — DESIGN_PROMPT_pixel-gallery.md.
 * 방·캐릭터·걷기는 Phaser(PixelRoom, 이 화면에서만 내려받음), 막대·카드·미니맵·목록은 React.
 * '3D로 걷기'를 켜면 같은 전시장을 3D 방(PixelRoom3D, three.js — 켤 때만 내려받음)으로 본다 — 내 캐릭터가 보이는 시점이 기본, 내 눈으로 보기(1인칭)로 바꿀 수 있다. 고른 방식은 이 기기에 기억.
 * 도장·사진 창·지도·다음 사진은 두 방식이 같은 것을 쓴다. 3D를 못 여는 기기는 위에서 보는 방으로 돌아간다.
 * 관람 도장은 이 기기에만(작가별 localStorage) — 서버에 남기지 않는다.
 * 조작(PC·휴대폰): 누르기·끌기·두 손가락·휠은 PixelRoom, 키보드는 useRoomKeys, 여기서는 단추(다음 사진·지도·확대)를 얹는다.
 */

const prefersReduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const introKey = (p: string) => `pixel_intro_seen_${p}`;
const KEYS_HINT = 'pixel_keys_hint_seen';
const VIEW_MODE = 'pixel_view_mode';
const SHARP_3D = 'pixel_3d_sharp';
const HINT_3D = 'pixel_3d_hint_seen';
/** 3D 시점 — 'eye'면 내 눈으로 보기(1인칭), 없거나 다른 값이면 내 캐릭터 보기 */
const CAM_3D = 'pixel_3d_cam';
const stored = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 기억하지 못해도 된다 */ } };
type Room3D = typeof import('../components/pixel/PixelRoom3D').default;
const BAR_H = 52;

function HappyFace({ size = 2 }: { size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    drawHappy(ctx, 0, 0, size);
  }, [size]);
  return <canvas ref={ref} width={12 * size} height={14 * size} aria-hidden="true" style={{ imageRendering: 'pixelated', flexShrink: 0 }} />;
}

/**
 * 방 위에 얹는 것들은 도트 패널 — 둥근 모서리 대신 3px 계단 모서리(테두리를 그림자 네 조각으로 그려 귀퉁이가 비게)와
 * 아래로 떨어지는 딱딱한 그림자. 색은 토큰 그대로, 글자는 본문 글꼴 그대로(도트 글꼴을 따로 받지 않는다).
 */
const pixelBox = (edge: string, drop = true): React.CSSProperties => ({
  borderRadius: 0, border: 'none',
  boxShadow: `-3px 0 0 ${edge}, 3px 0 0 ${edge}, 0 -3px 0 ${edge}, 0 3px 0 ${edge}${drop ? ', 0 7px 0 rgba(0,0,0,0.5)' : ''}`,
});
const card: React.CSSProperties = {
  position: 'absolute', left: 15, right: 15, bottom: 'calc(19px + env(safe-area-inset-bottom, 0px))',
  margin: '0 auto', maxWidth: 420, background: COLORS.darkSurface, padding: 16, color: COLORS.darkText,
  ...pixelBox(COLORS.darkText),
};
/** 방 위에 얹는 아래 묶음 — '다음 사진' 단추와 카드가 한 줄로 쌓인다(엄지가 닿는 자리) */
const dock: React.CSSProperties = {
  position: 'absolute', left: 15, right: 15, bottom: 'calc(19px + env(safe-area-inset-bottom, 0px))',
  margin: '0 auto', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 16, pointerEvents: 'none',
};
const cardIn: React.CSSProperties = { ...card, position: 'static', margin: 0, maxWidth: 'none', pointerEvents: 'auto' };
const floatBtn: React.CSSProperties = {
  background: COLORS.darkSurface, color: COLORS.darkText,
  cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  ...pixelBox(COLORS.darkTextSub),
};
const kbd: React.CSSProperties = { fontWeight: 700, color: COLORS.darkText };
/** 큰 지도 한 칸의 크기 — 시트 너비(휴대폰은 화면 너비)에 맞춘다 */
const bigScale = (w: number, h: number) => {
  const vw = typeof window === 'undefined' ? 390 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  return Math.max(6, Math.min(16, Math.floor(Math.min(Math.min(vw, 460) - 64, vh * 0.5) / Math.max(w, h))));
};
const primaryBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.darkAccent, color: COLORS.darkOnAccent,
  fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
};
/** 방 위 카드 안의 단추 — 흰 도트 단추 */
const pixelBtn: React.CSSProperties = { ...primaryBtn, ...pixelBox(COLORS.darkAccent, false), minHeight: 38, margin: 3 };
const ghostBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.darkBorder}`, background: 'transparent', color: COLORS.darkText,
  fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
};

/** 마우스·손가락으로 누른 단추는 초점을 놓는다 — 그래야 바로 이어서 Enter가 '사진 크게 보기'로 간다(키보드로 누른 단추는 초점 그대로) */
const dropFocus = (e: React.MouseEvent<HTMLElement>) => { if (e.detail > 0) e.currentTarget.blur(); };

export default function PixelGalleryPage() {
  const { profileName = '' } = useParams();
  const [data, setData] = useState<PublicGallery | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notfound' | 'error'>('loading');
  const [view, setView] = useState<'room' | 'list'>('room');
  const [roomFailed, setRoomFailed] = useState(false);
  const [roomReady, setRoomReady] = useState(false);
  const [pos, setPos] = useState<GalleryPoint | null>(null);
  const [nearIdx, setNearIdx] = useState(-1);
  const [stampIds, setStampIds] = useState<number[]>([]);
  const [modalPhoto, setModalPhoto] = useState<PhotoResponse | null>(null);
  const [intro, setIntro] = useState(false);
  const [complete, setComplete] = useState<'none' | 'pending' | 'show' | 'done'>('none');
  const [myAvatar, setMyAvatar] = useState<GalleryAvatar | null>(() => readMyAvatar());
  const [charOpen, setCharOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [keysHint, setKeysHint] = useState(false);
  /** 3D로 걷기 — 고른 방식은 이 기기에 기억한다 */
  const [mode3d, setMode3d] = useState(() => stored(VIEW_MODE) === '3d');
  const [sharp, setSharp] = useState(() => stored(SHARP_3D) === '1');
  const [third, setThird] = useState(() => stored(CAM_3D) !== 'eye');
  const [hint3d, setHint3d] = useState(() => !stored(HINT_3D));
  const [no3d, setNo3d] = useState(false);
  const [Room3d, setRoom3d] = useState<Room3D | null>(null);
  /** '다음 사진'으로 마지막에 보낸 액자 — 도착 전에 또 누르면 그다음으로 */
  const lastTour = useRef(-1);
  const mapClose = useRef<(() => void) | null>(null);
  const controllerRef = useRef<RoomController | null>(null);
  const reducedMotion = useMemo(prefersReduced, []);
  const touch = useMemo(isTouch, []);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    galleryApi.getPublic(profileName)
      .then(g => {
        if (!alive) return;
        setData(g);
        setStatus('ready');
        const owned = new Set(g.layout.frames.filter(isPhotoFrame).map(f => f.photoId));
        const saved = readStamps(profileName).filter(id => owned.has(id));
        setStampIds(saved);
        setComplete(saved.length > 0 && saved.length >= owned.size ? 'done' : 'none');
        try { setIntro(!localStorage.getItem(introKey(profileName))); } catch { setIntro(true); }
        try { setKeysHint(!localStorage.getItem(KEYS_HINT)); } catch { setKeysHint(false); }
        lastTour.current = -1;
      })
      .catch(err => { if (alive) setStatus(err?.response?.status === 404 ? 'notfound' : 'error'); });
    return () => { alive = false; };
  }, [profileName]);

  useEffect(() => {
    if (!data) return undefined;
    return applyPageMeta({
      title: `${data.owner.name}의 픽셀 전시장 — Happiness`,
      description: `${data.owner.name}님의 사진을 작은 도트 방에서 걸어 다니며 감상해 보세요.`,
    });
  }, [data]);

  const photoById = useMemo(() => new Map((data?.photos ?? []).map(p => [p.id, p])), [data]);
  const photoUrls = useMemo(() => {
    const m: Record<number, string> = {};
    (data?.photos ?? []).forEach(p => { m[p.id] = p.thumbnailUrl || p.imageUrl; });
    return m;
  }, [data]);
  const layout = data?.layout ?? null;
  // 방문객이 고른 내 캐릭터(이 기기에 저장)가 있으면 그것으로, 없으면 작가가 정한 캐릭터로 걷는다
  const ownerAvatar = useMemo(() => readAvatar(data?.avatar), [data]);
  const avatar = myAvatar ?? ownerAvatar;
  const pickAvatar = useCallback((a: GalleryAvatar | null) => { setMyAvatar(a); writeMyAvatar(a); }, []);
  const npc = useMemo(() => (layout ? npcSpot(layout) : null), [layout]);
  // 걸린 순서대로, 같은 사진은 한 번만
  const orderedPhotos = useMemo(() => {
    const seen = new Set<number>();
    const out: PhotoResponse[] = [];
    (layout?.frames ?? []).forEach(f => {
      const p = photoById.get(f.photoId);
      if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); }
    });
    return out;
  }, [layout, photoById]);
  const stamps = useMemo(() => new Set(stampIds), [stampIds]);
  const total = orderedPhotos.length;
  const got = orderedPhotos.filter(p => stamps.has(p.id)).length;
  const left = total - got;
  const miniScale = layout ? Math.max(2, Math.min(4, Math.floor(100 / Math.max(layout.grid.w, layout.grid.h)))) : 2;

  const openPhoto = useCallback((p: PhotoResponse | undefined) => {
    if (!p) return;
    setModalPhoto(p);
    setIntro(false);
    // 새 도장은 손에도 알려 준다(지원하는 휴대폰만, 움직임 줄이기면 끔)
    if (!stamps.has(p.id) && !reducedMotion) { try { navigator.vibrate?.(12); } catch { /* 없어도 된다 */ } }
    setStampIds(prev => {
      if (prev.includes(p.id)) return prev;
      const next = [...prev, p.id];
      writeStamps(profileName, next);
      return next;
    });
  }, [profileName, stamps, reducedMotion]);

  // 방 안 도장 표시(번쩍·+1·도장)는 사진 창을 닫은 뒤에 찍는다 — 창에 가려진 채 끝나면 받은 줄 모른다
  const [roomSeen, setRoomSeen] = useState(stamps);
  useEffect(() => {
    if (!modalPhoto) setRoomSeen(stamps);
  }, [modalPhoto, stamps]);

  // 마지막 도장은 사진을 닫은 뒤에 축하한다
  useEffect(() => {
    if (total > 0 && got >= total && complete === 'none') setComplete('pending');
  }, [got, total, complete]);
  useEffect(() => {
    if (!modalPhoto && complete === 'pending') setComplete('show');
  }, [modalPhoto, complete]);

  const dismissIntro = useCallback(() => {
    setIntro(false);
    try { localStorage.setItem(introKey(profileName), '1'); } catch { /* 다음에 또 보여도 괜찮다 */ }
  }, [profileName]);
  const introRef = useRef(intro);
  introRef.current = intro;

  const onStep = useCallback((p: GalleryPoint) => {
    setPos(p);
    setNearIdx(-1);
    if (introRef.current) dismissIntro(); // 걷기 시작하면 안내는 접는다
  }, [dismissIntro]);
  const onArrive = useCallback((p: GalleryPoint) => {
    setPos(p);
    if (!layout) return;
    const i = frameAt(layout, p);
    setNearIdx(i);
    if (i >= 0) lastTour.current = i;
  }, [layout]);
  const onNpc = useCallback(() => setIntro(true), []);
  const onReady = useCallback(() => setRoomReady(true), []);
  const onError = useCallback(() => { setRoomFailed(true); setView('list'); }, []);

  // ── 3D로 걷기 ──
  const switchMode = useCallback((to3d: boolean) => {
    setRoomReady(false);
    setNearIdx(-1);
    setMode3d(to3d);
    store(VIEW_MODE, to3d ? '3d' : '2d');
  }, []);
  // 3D를 못 여는 기기(WebGL 없음·부품을 못 받음)는 위에서 보는 방으로 돌려보낸다
  const on3dError = useCallback(() => {
    setNo3d(true);
    switchMode(false);
    toast('이 기기에서는 3D를 열지 못해 위에서 보는 방으로 보여 드려요.', { kind: 'info' });
  }, [switchMode]);
  useEffect(() => {
    if (!mode3d || Room3d) return undefined;
    let alive = true;
    import('../components/pixel/PixelRoom3D')
      .then((m) => { if (alive) setRoom3d(() => m.default); })
      .catch(() => { if (alive) on3dError(); });
    return () => { alive = false; };
  }, [mode3d, Room3d, on3dError]);
  // 3D는 칸이 바뀌어도 앞에 둔 액자가 그대로일 수 있다 — 가까운 액자는 onNear가 따로 알려 준다
  const onStep3d = useCallback((p: GalleryPoint) => {
    setPos(p);
    if (introRef.current) dismissIntro();
  }, [dismissIntro]);
  const onNear3d = useCallback((i: number) => {
    setNearIdx(i);
    if (i >= 0) lastTour.current = i;
  }, []);
  // 액자를 눌러 그 앞에 섰다(위에서 보기·3D 공통) — 원본 사진을 크게 연다
  const onOpenFrame = useCallback((i: number) => {
    const f = layout?.frames[i];
    if (!f) return;
    if (!isPhotoFrame(f)) { toast('아직 사진이 걸리지 않은 액자예요.', { kind: 'info' }); return; }
    openPhoto(photoById.get(f.photoId));
  }, [layout, photoById, openPhoto]);
  const toggleSharp = () => setSharp((v) => { store(SHARP_3D, v ? '0' : '1'); return !v; });
  const toggleThird = () => setThird((v) => { store(CAM_3D, v ? 'eye' : 'me'); return !v; });
  const closeHint3d = () => { setHint3d(false); store(HINT_3D, '1'); };

  const nearPhoto = layout && nearIdx >= 0 ? photoById.get(layout.frames[nearIdx]?.photoId) : undefined;

  // 가까운 순서로 도는 관람 동선 — '다음 사진'은 아직 안 본 사진부터 데려간다
  const tour = useMemo(() => (layout ? tourOrder(layout) : []), [layout]);
  const goNext = useCallback(() => {
    if (!layout || !tour.length) return;
    const i = nextInTour(layout, tour, nearIdx >= 0 ? nearIdx : lastTour.current, stamps);
    if (i < 0) return;
    lastTour.current = i;
    if (introRef.current) dismissIntro();
    const c = controllerRef.current;
    if (c?.walkToFrame) c.walkToFrame(i); else c?.walkTo(standOf(layout.frames[i]));
  }, [layout, tour, nearIdx, stamps, dismissIntro]);

  // 큰 지도에서 누른 곳으로 — 액자 근처를 누르면 그 액자 앞으로
  const pickOnMap = useCallback((p: GalleryPoint) => {
    if (!layout) return;
    let best = -1;
    let bestD = 9;
    layout.frames.forEach((f, i) => {
      const d = Math.max(Math.abs(f.x - p.x), Math.abs(f.y - p.y));
      if (d <= 1 && d < bestD) { best = i; bestD = d; }
    });
    if (best >= 0) lastTour.current = best;
    const target = best >= 0 ? standOf(layout.frames[best]) : p;
    if (best < 0 && !walkable(layout, solidSet(layout), p.x, p.y)) return;
    const c = controllerRef.current;
    if (best >= 0 && c?.walkToFrame) c.walkToFrame(best); else c?.walkTo(target);
    (mapClose.current ?? (() => setMapOpen(false)))();
  }, [layout]);

  const closeKeysHint = () => {
    setKeysHint(false);
    try { localStorage.setItem(KEYS_HINT, '1'); } catch { /* 다음에 또 보여도 괜찮다 */ }
  };

  // 방향키·WASD를 누르고 있으면 계속 걷기, +/−로 확대. Enter·Space 앞 사진 보기, N 다음 사진, M 지도
  const roomLive = view === 'room' && status === 'ready' && roomReady && !roomFailed;
  useRoomKeys(controllerRef, roomLive && !modalPhoto && !charOpen && !mapOpen, (code, e) => {
    const t = e.target as HTMLElement | null;
    const free = !t || t === document.body; // 단추에 초점이 있으면 Enter·Space는 그 단추 몫
    if ((code === 'Enter' || code === 'NumpadEnter' || code === 'Space') && free && nearPhoto && !intro) { openPhoto(nearPhoto); return true; }
    if (code === 'KeyN') { goNext(); return true; }
    if (code === 'KeyM') { setMapOpen(true); return true; }
    return false;
  });

  const portfolioPath = `/portfolio/${encodeURIComponent(profileName)}`;

  if (status !== 'ready' || !data || !layout) {
    return (
      <div style={{ position: 'fixed', inset: 0, overflowY: 'auto', background: COLORS.darkBg, color: COLORS.darkText, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        {status === 'loading' ? (
          <p role="status" style={{ fontSize: 14, color: COLORS.darkTextSub }}>전시장 문을 여는 중…</p>
        ) : (
          <div style={{ textAlign: 'center', maxWidth: 320 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><HappyFace size={4} /></div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, wordBreak: 'keep-all' }}>
              {status === 'notfound' ? '아직 문을 열지 않은 전시장이에요' : '전시장을 불러오지 못했어요'}
            </h1>
            <p style={{ margin: '8px 0 20px', fontSize: 14, lineHeight: 1.6, color: COLORS.darkTextSub, wordBreak: 'keep-all' }}>
              {status === 'notfound' ? '작가가 전시장을 공개하면 여기서 볼 수 있어요.' : '잠시 후 다시 시도해 주세요.'}
            </p>
            <Link to={portfolioPath} style={{ ...primaryBtn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>포트폴리오로 가기</Link>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: COLORS.darkBg, color: COLORS.darkText }}>
      <style>{'.pgv-keys{display:none}@media (min-width:900px){.pgv-keys{display:inline-flex}}'}</style>
      <header style={{
        position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2, background: COLORS.darkSurface, borderBottom: `1px solid ${COLORS.darkBorder}`,
        paddingTop: 'env(safe-area-inset-top, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)',
      }}>
        <div style={{ height: BAR_H, display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px 0 4px' }}>
          <Link to={portfolioPath} aria-label="포트폴리오로 돌아가기"
            style={{ minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: COLORS.darkText, textDecoration: 'none', fontSize: 20 }}>←</Link>
          <h1 style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {data.owner.name}의 전시장
          </h1>
          {view === 'room' && !roomFailed && (!mode3d || third) && (
            <button type="button" onClick={() => setCharOpen(true)} aria-label={`내 캐릭터 고르기 — 지금 ${avatarLabel(avatar)}`} title="내 캐릭터 고르기"
              style={{ ...ghostBtn, width: 40, minWidth: 40, minHeight: 40, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: 30, overflow: 'hidden' }}><AvatarPreview avatar={avatar} scale={2} /></span>
            </button>
          )}
          <span aria-label={`관람 도장 ${total}개 중 ${got}개`}
            style={{ fontSize: 13, fontWeight: 700, padding: '6px 10px', borderRadius: 999, background: COLORS.darkElevated, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            도장 <span key={got} className="ui-badge-pop" style={{ display: 'inline-block', color: total > 0 && got === total ? COLORS.success : undefined }}>{got}</span>/{total}
          </span>
          {!roomFailed && (
            <button type="button" onClick={() => setView(v => (v === 'room' ? 'list' : 'room'))}
              style={{ ...ghostBtn, minHeight: 36, padding: '0 12px', fontSize: 13 }}>
              {view === 'room' ? '목록으로 보기' : '방으로 보기'}
            </button>
          )}
        </div>
      </header>

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: `calc(${BAR_H}px + env(safe-area-inset-top, 0px))` }}>
        {view === 'room' && !roomFailed && (
          <>
            {!mode3d && (
              <PixelRoom layout={layout} photoUrls={photoUrls} avatar={avatar} npc={npc} seen={roomSeen} start={pos} reducedMotion={reducedMotion}
                controllerRef={controllerRef} onStep={onStep} onArrive={onArrive} onOpen={onOpenFrame} onNpc={onNpc} onReady={onReady} onError={onError} />
            )}
            {mode3d && Room3d && (
              <Room3d layout={layout} photoUrls={photoUrls} avatar={avatar} third={third} npc={npc} seen={roomSeen} start={pos} sharp={sharp} reducedMotion={reducedMotion}
                controllerRef={controllerRef} onStep={onStep3d} onNear={onNear3d} onOpen={onOpenFrame} onNpc={onNpc} onReady={onReady} onError={on3dError} />
            )}
            {!roomReady && (
              <p role="status" style={{ position: 'absolute', inset: 0, margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: COLORS.darkTextSub }}>
                전시장 문을 여는 중…
              </p>
            )}
            {roomReady && (
              <div style={{ position: 'absolute', top: 15, right: 'calc(15px + env(safe-area-inset-right, 0px))', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 16 }}>
                <button type="button" onClick={() => setMapOpen(true)} aria-label="전시장 지도 크게 보기" title={touch ? undefined : '지도 크게 보기 (M)'}
                  style={{ ...floatBtn, padding: 0, overflow: 'hidden' }}>
                  <GalleryMap layout={layout} pos={pos} stamps={stamps} scale={miniScale} />
                </button>
                <div role="group" aria-label="확대와 축소" style={{ display: 'flex', flexDirection: 'column', ...pixelBox(COLORS.darkTextSub) }}>
                  <button type="button" onClick={e => { controllerRef.current?.zoomBy(1); dropFocus(e); }} aria-label="확대" title={touch ? undefined : '확대 (+)'}
                    style={{ ...floatBtn, boxShadow: 'none', width: 40, height: 40, fontSize: 20, fontWeight: 600 }}>＋</button>
                  <button type="button" onClick={e => { controllerRef.current?.zoomBy(-1); dropFocus(e); }} aria-label="축소" title={touch ? undefined : '축소 (−)'}
                    style={{ ...floatBtn, boxShadow: 'none', borderTop: `3px solid ${COLORS.darkTextSub}`, width: 40, height: 40, fontSize: 20, fontWeight: 600 }}>−</button>
                </div>
              </div>
            )}
            {roomReady && (
              <div style={{
                position: 'absolute', top: 15, left: 'calc(15px + env(safe-area-inset-left, 0px))', maxWidth: 'calc(100% - 150px)',
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 16,
              }}>
                {!no3d && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                    <button type="button" onClick={e => { switchMode(!mode3d); dropFocus(e); }}
                      style={{ ...floatBtn, minHeight: 40, padding: '0 12px', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {mode3d ? '위에서 보기' : '3D로 걷기'}
                    </button>
                    {mode3d && (
                      <button type="button" onClick={e => { toggleThird(); dropFocus(e); }}
                        style={{ ...floatBtn, minHeight: 40, padding: '0 12px', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {third ? '내 눈으로 보기' : '내 캐릭터 보기'}
                      </button>
                    )}
                    {mode3d && (
                      <button type="button" onClick={e => { toggleSharp(); dropFocus(e); }} aria-pressed={sharp}
                        style={{ ...floatBtn, minHeight: 40, padding: '0 12px', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {sharp ? '도트로 보기' : '선명하게 보기'}
                      </button>
                    )}
                  </div>
                )}
                {!mode3d && !touch && keysHint && (
                  <p className="pgv-keys" style={{
                    margin: 0, padding: '4px 4px 4px 12px', alignItems: 'center', gap: 6,
                    background: COLORS.darkSurface, ...pixelBox(COLORS.darkTextSub), fontSize: 12, color: COLORS.darkTextSub, whiteSpace: 'nowrap',
                  }}>
                    <span><b style={kbd}>방향키</b> 걷기 · <b style={kbd}>Enter</b> 사진 보기 · <b style={kbd}>N</b> 다음 사진 · <b style={kbd}>M</b> 지도 · <b style={kbd}>+ −</b> 확대</span>
                    <button type="button" onClick={closeKeysHint} aria-label="단축키 안내 닫기"
                      style={{ width: 28, height: 28, borderRadius: 0, border: 'none', background: 'transparent', color: COLORS.darkTextSub, cursor: 'pointer', fontSize: 14, fontFamily: 'inherit' }}>✕</button>
                  </p>
                )}
                {mode3d && hint3d && !intro && (
                  <p style={{
                    margin: 0, padding: '4px 4px 4px 12px', display: 'flex', alignItems: 'center', gap: 6,
                    background: COLORS.darkSurface, ...pixelBox(COLORS.darkTextSub), fontSize: 12, lineHeight: 1.5, color: COLORS.darkTextSub, wordBreak: 'keep-all',
                  }}>
                    {touch ? (
                      <span>화면 <b style={kbd}>왼쪽</b>을 끌면 걷고 <b style={kbd}>오른쪽</b>을 끌면 둘러봐요. 바닥이나 액자를 누르면 그리로 가요.</span>
                    ) : (
                      <span><b style={kbd}>↑ ↓</b> 걷기 · <b style={kbd}>← →</b> 돌기 · <b style={kbd}>끌기</b> 둘러보기 · <b style={kbd}>Enter</b> 사진 보기 · <b style={kbd}>N</b> 다음 사진</span>
                    )}
                    <button type="button" onClick={closeHint3d} aria-label="3D 조작 안내 닫기"
                      style={{ width: 28, height: 28, flexShrink: 0, borderRadius: 0, border: 'none', background: 'transparent', color: COLORS.darkTextSub, cursor: 'pointer', fontSize: 14, fontFamily: 'inherit' }}>✕</button>
                  </p>
                )}
              </div>
            )}
            {roomReady && (
              <span className="sr-only">
                {mode3d
                  ? "3D 전시장이에요. 방향키 위아래로 걷고 좌우로 돌아요. 액자를 앞에 두면 아래에 사진 카드가 나와요. '다음 사진' 단추는 아직 안 본 사진 앞으로 데려다줘요. 같은 사진은 목록으로 보기에서도 볼 수 있어요."
                  : "바닥을 누르거나 방향키를 누르고 있으면 걸어 다녀요. 액자 앞에 서면 아래에 사진 카드가 나와요. '다음 사진' 단추는 아직 안 본 사진 앞으로 데려다줘요. 같은 사진은 목록으로 보기에서도 볼 수 있어요."}
              </span>
            )}

            {roomReady && complete !== 'show' && (
              <div style={dock}>
                {!intro && tour.length > 1 && (
                  <button type="button" onClick={e => { goNext(); dropFocus(e); }} title={touch ? undefined : '다음 사진으로 (N)'}
                    aria-label={left > 0 ? `다음 사진으로 걸어가기 — 안 본 사진 ${left}장` : '다음 사진으로 걸어가기'}
                    style={{ ...floatBtn, alignSelf: 'flex-end', pointerEvents: 'auto', minHeight: 44, padding: '0 16px', fontSize: 14, fontWeight: 700, gap: 6, whiteSpace: 'nowrap' }}>
                    {left > 0 && <span style={{ fontSize: 12, fontWeight: 600, color: COLORS.darkTextSub }}>안 본 사진 {left}장</span>}
                    다음 사진 ›
                  </button>
                )}

                {intro && (
                  <section aria-label="해피의 안내" style={cardIn}>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      <HappyFace size={3} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>어서 오세요, 해피예요!</p>
                        <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: 1.6, color: COLORS.darkTextSub, wordBreak: 'keep-all' }}>
                          {mode3d && (touch
                            ? '화면 왼쪽을 끌면 걷고 오른쪽을 끌면 둘러봐요. 바닥을 누르면 그리로 걸어가요.'
                            : '방향키 ↑↓로 걷고 ←→로 돌아요. 화면을 끌면 둘러보고, 바닥을 누르면 그리로 걸어가요.')}
                          {!mode3d && (touch
                            ? '바닥을 누르면 그쪽으로 걸어가요. 누른 채 끌면 그 방향으로 계속 걸어요.'
                            : '바닥을 누르거나 방향키를 누르고 있으면 걸어 다녀요.')} 액자 앞에 서면 사진을 크게 볼 수 있어요.
                          {total > 0 ? ` 사진 ${total}장을 모두 보고 도장을 모아 보세요.` : ''}
                        </p>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                      <button type="button" style={pixelBtn} onClick={dismissIntro}>둘러보기 시작</button>
                    </div>
                  </section>
                )}

                {!intro && nearPhoto && (
                  <section aria-label="앞에 있는 사진" style={{ ...cardIn, display: 'flex', alignItems: 'center', gap: 12, padding: 12 }}>
                    <img src={nearPhoto.thumbnailUrl || nearPhoto.imageUrl} alt="" width={56} height={56}
                      style={{ width: 56, height: 56, objectFit: 'cover', flexShrink: 0, background: COLORS.darkElevated, border: `2px solid ${COLORS.darkText}`, boxSizing: 'border-box' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {nearPhoto.title || '제목 없는 사진'}
                      </p>
                      <p style={{ margin: '2px 0 0', fontSize: 13, color: COLORS.darkTextSub }}>
                        {stamps.has(nearPhoto.id) ? '도장 받은 사진' : '처음 보는 사진'}{touch ? '' : ' · Enter로 보기'}
                      </p>
                    </div>
                    <button type="button" style={pixelBtn} onClick={() => openPhoto(nearPhoto)}>크게 보기</button>
                  </section>
                )}
              </div>
            )}
          </>
        )}

        {view === 'list' && (
          <div style={{ position: 'absolute', inset: 0, overflowY: 'auto', padding: '20px 16px calc(32px + env(safe-area-inset-bottom, 0px))' }}>
            <div style={{ maxWidth: 960, margin: '0 auto' }}>
              {roomFailed && (
                <p role="status" style={{ margin: '0 0 16px', padding: '10px 12px', borderRadius: 10, background: COLORS.darkElevated, fontSize: 13, color: COLORS.darkTextSub }}>
                  이 기기에서는 방을 열지 못해 목록으로 보여 드려요.
                </p>
              )}
              <p style={{ margin: '0 0 12px', fontSize: 13, color: COLORS.darkTextSub }}>벽에 걸린 순서대로 보여요 · {total}장</p>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                {orderedPhotos.map(p => (
                  <li key={p.id}>
                    <button type="button" onClick={() => openPhoto(p)}
                      style={{ display: 'block', width: '100%', padding: 0, border: 'none', background: 'none', color: 'inherit', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                      <span style={{ position: 'relative', display: 'block', aspectRatio: '1', borderRadius: 10, overflow: 'hidden', background: COLORS.darkElevated }}>
                        <img src={p.thumbnailUrl || p.imageUrl} alt={p.title || '사진'} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        {stamps.has(p.id) && (
                          <span style={{ position: 'absolute', top: 6, right: 6, fontSize: 11, fontWeight: 700, padding: '3px 7px', borderRadius: 999, background: 'rgba(10,10,10,0.78)', color: COLORS.darkText }}>도장 ✓</span>
                        )}
                      </span>
                      <span style={{ display: 'block', marginTop: 6, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title || '제목 없는 사진'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {complete === 'show' && !modalPhoto && (
          <section aria-label="관람 완료" role="status" style={{ ...card, textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}><CheckMark size={44} color={COLORS.success} /></div>
            <p style={{ margin: '10px 0 0', fontSize: 17, fontWeight: 800 }}>관람 완료!</p>
            <p style={{ margin: '6px 0 14px', fontSize: 14, color: COLORS.darkTextSub, wordBreak: 'keep-all' }}>
              {data.owner.name}님의 사진 {total}장을 모두 보고 도장을 다 모았어요.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link to={portfolioPath} style={{ ...pixelBtn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>포트폴리오 보기</Link>
              <button type="button" style={{ ...ghostBtn, ...pixelBox(COLORS.darkTextSub, false), minHeight: 38, margin: 3 }} onClick={() => setComplete('done')}>계속 둘러보기</button>
            </div>
          </section>
        )}
      </div>

      {modalPhoto && <PhotoModal photo={modalPhoto} onClose={() => setModalPhoto(null)} />}
      {mapOpen && (
        <BottomSheet title="전시장 지도" onClose={() => setMapOpen(false)} maxWidth={460} closeRef={mapClose}>
          <div style={{ padding: '4px 20px 20px' }}>
            <p style={{ margin: '0 0 12px', fontSize: 14, color: COLORS.textSecondary, wordBreak: 'keep-all' }}>가고 싶은 곳을 누르면 걸어가요. 액자를 누르면 그 앞에 서요.</p>
            <div style={{ display: 'flex', justifyContent: 'center', padding: 12, borderRadius: 14, background: COLORS.darkBg }}>
              <GalleryMap layout={layout} pos={pos} stamps={stamps} scale={bigScale(layout.grid.w, layout.grid.h)} onPick={pickOnMap}
                style={{ maxWidth: '100%', height: 'auto' }} />
            </div>
            <ul style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: '6px 16px', margin: '12px 0 0', padding: 0, fontSize: 13, color: COLORS.textSecondary }}>
              {([[MAP_COLORS.me, '나'], [MAP_COLORS.unseen, `안 본 사진 ${left}장`], [MAP_COLORS.seen, `본 사진 ${got}장`]] as const).map(([c, label]) => (
                <li key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: c, border: `1px solid ${COLORS.border}` }} />{label}
                </li>
              ))}
            </ul>
          </div>
        </BottomSheet>
      )}
      {charOpen && (
        <BottomSheet title="내 캐릭터 고르기" onClose={() => setCharOpen(false)} maxWidth={460}
          footer={myAvatar ? (
            <div style={{ padding: '10px 20px 16px', borderTop: `1px solid ${COLORS.border}` }}>
              <button type="button" onClick={() => pickAvatar(null)}
                style={{ width: '100%', minHeight: 44, borderRadius: 12, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                작가가 정한 캐릭터로 돌아가기
              </button>
            </div>
          ) : undefined}>
          <div style={{ padding: '8px 20px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 14, marginBottom: 16, borderRadius: 14, background: COLORS.darkBg }}>
              <AvatarPreview avatar={avatar} scale={5} label={`지금 캐릭터: ${avatarLabel(avatar)}`} />
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: COLORS.darkTextSub, wordBreak: 'keep-all' }}>
                고르면 바로 바뀌어요. 이 기기에 기억해 두고 다른 전시장에서도 같은 캐릭터로 걸어요.
              </p>
            </div>
            <AvatarPicker avatar={avatar} onChange={pickAvatar} />
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
