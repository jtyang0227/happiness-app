import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { photoApi } from '../../services/api';
import { COLORS } from '../../constants/colors';
import PhotoModal from '../photo/PhotoModal';
import { BASE_PHOTOS, pickWallPhotos, type WallPhoto } from '../../utils/wallPhotos';
import { wall, wallCanRun, type WallState } from '../../utils/wallEngine';
import { WALL_PIECES, type WallShow } from '../../utils/wallPieces';

/**
 * 첫 화면 전시장 — 만지면 다음 사진이 되는 사진 벽 (DESIGN_PROMPT_home-exhibition-wall.md, DESIGN_PROMPT_wall-works.md).
 * 로그인 없이 누구나 본다. 먼저 사진 한 장이 그냥 보이고, 엔진이 준비되면 같은 자리에서 이어진다.
 * full = 전시 모드(happiness.io.kr로 들어오면 처음 보이는 화면, pages/ShowPage) — 화면을 채우고 아래 한 줄에서 앱으로 넘어간다.
 * full이 아니면(둘러보기 출사) 만지는 효과 없이 사진만 부드럽게 바뀐다 — 엔진도 받지 않는다(사용자 요청 12-29).
 * piece = 걸 작품. 정하지 않으면 작품들을 차례로 바꿔 건다. 정하면 아래 줄에서 다른 작품으로 옮겨 갈 수 있다(pages/WallPiecePage).
 * 벽 위에는 글자를 올리지 않는다(사진에 집중 — 사용자 요청 12-23). 제목·작가는 벽 아래 한 줄.
 */
const WAIT_API = 2500;
const NEXT_STILL = 24000;
const NEXT_SLIDE = 8000;
const ASK_AGAIN = [8000, 15000, 30000, 60000];

// 다른 화면에 다녀와도 같은 사진들로 이어 간다
let kept: WallPhoto[] | null = null;
// 서버가 실제로 답한 목록인지(기본 그림만 걸어 둔 상태면 다시 물어본다)
let answered = false;

type Props = { full?: boolean; piece?: WallShow; leave?: string; onLeave?: () => void };

export default function ExhibitionWall({ full = false, piece = 'tour', leave = '해피니스 둘러보기', onLeave }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [photos, setPhotos] = useState<WallPhoto[]>(kept || []);
  const [key, setKey] = useState<string | null>(wall.current());
  const [engine, setEngine] = useState<WallState>(wall.state());
  const [hanging, setHanging] = useState(piece);
  const [still] = useState(() => !full || wall.state() === 'dead' || !wallCanRun());
  const [loaded, setLoaded] = useState(false);
  // 사진만 바꿀 때: [바로 앞 사진, 다 받아서 보이는 사진] — 새 사진이 앞 사진 위로 겹쳐 떠오르게
  const [seen, setSeen] = useState<(WallPhoto | null)[]>([null, null]);
  const [big, setBig] = useState(false);
  const [ran, setRan] = useState(wall.state() === 'on');
  const [sound, setSound] = useState(false);
  const [open, setOpen] = useState<any>(null);
  const hands = useRef(new Map<number, [number, number]>());
  const closeRef = useRef<HTMLButtonElement>(null);
  const bigRef = useRef<HTMLButtonElement>(null);
  const wasBig = useRef(false);
  const inView = useRef(true);
  const covered = useRef(false);

  // 목록이 뒤늦게 바뀌면 지금 걸린 것이 새 목록에 없는 기본 그림일 수 있다
  const now = photos.find(p => p.key === key) || (photos.length && BASE_PHOTOS.find(p => p.key === key)) || photos[0] || null;
  const noEngine = still || engine === 'dead';
  const running = !noEngine && engine === 'on';
  // 엔진은 되지만 이 작품만 버거운 기기에서도 사진만 보여 준다
  const stillOnly = noEngine || engine === 'slow';
  const isSeen = seen[1]?.key === now?.key;
  const under = stillOnly ? seen[isSeen ? 0 : 1] : null;

  // 사진 목록 — 서버가 늦거나 잠들어 있으면(무료 서버는 깨는 데 1~2분) 기본 그림을 먼저 걸고, 깰 때까지 다시 물어본다
  useEffect(() => {
    if (answered) return undefined;
    let alive = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const ratio = boxRef.current ? boxRef.current.clientWidth / Math.max(1, boxRef.current.clientHeight) : 1.6;
    const base = () => { if (alive && !kept) { kept = BASE_PHOTOS; setPhotos(kept); } };
    const timer = setTimeout(base, WAIT_API);
    const ask = (tries: number) => {
      photoApi.search({ page: 0, size: 60 })
        .then((res: any) => {
          if (!alive) return;
          clearTimeout(timer);
          answered = true;
          kept = pickWallPhotos(Array.isArray(res?.data) ? res.data : [], ratio);
          setPhotos(kept);
        })
        .catch(() => {
          base();
          if (alive && tries < ASK_AGAIN.length) again = setTimeout(() => ask(tries + 1), ASK_AGAIN[tries]);
        });
    };
    ask(0);
    return () => { alive = false; clearTimeout(timer); clearTimeout(again); };
  }, []);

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
    // 창 크기를 끄는 동안에는 늘여 보여 주다가 멈추면 한 번만 다시 만든다(알갱이를 새로 까는 일이 무겁다)
    let timer: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(fit, 120); });
    ro.observe(box);
    const io = new IntersectionObserver(([e]) => { inView.current = e.isIntersecting; wall.pause(!e.isIntersecting || covered.current); }, { threshold: 0.05 });
    io.observe(box);
    return () => { clearTimeout(timer); ro.disconnect(); io.disconnect(); detach(); };
  }, [noEngine]);

  useEffect(() => { if (!still) wall.show(piece); }, [piece, still]);

  // 사진 창이 벽을 덮고 있는 동안에도 쉰다
  useEffect(() => {
    covered.current = Boolean(open);
    wall.pause(!inView.current || covered.current);
  }, [open]);

  // 사진이 먼저 보인 다음, 브라우저가 한가할 때 엔진을 받는다
  useEffect(() => {
    if (stillOnly || !loaded || engine !== 'off') return undefined;
    const w = window as any;
    const id = w.requestIdleCallback ? w.requestIdleCallback(() => wall.start(), { timeout: 3000 }) : setTimeout(() => wall.start(), 800);
    return () => { if (w.cancelIdleCallback) w.cancelIdleCallback(id); else clearTimeout(id); };
  }, [stillOnly, loaded, engine]);

  // 엔진을 쓰지 않는 기기에서는 사진만 천천히 바꾼다(누르면 바로 다음)
  const next = () => setKey(k => photos[(photos.findIndex(p => p.key === k) + 1) % photos.length].key);
  useEffect(() => {
    if (!stillOnly || photos.length < 2) return undefined;
    // 보이지 않을 때(아래로 내려갔거나, 사진 창이 덮었거나, 다른 탭)는 넘기지 않는다
    const t = setInterval(() => {
      if (!document.hidden && !covered.current && (boxRef.current?.getBoundingClientRect().bottom ?? 0) > 0) next();
    }, full ? NEXT_STILL : NEXT_SLIDE);
    return () => clearInterval(t);
  }, [stillOnly, photos, key, full]);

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
      if (e.key === 'Escape') setBig(false);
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
    hands.current.set(e.pointerId, [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]);
    wall.hands(hands.current);
  }, []);
  const lift = useCallback((e: React.PointerEvent) => {
    hands.current.delete(e.pointerId);
    wall.hands(hands.current);
  }, []);

  const hint = running ? WALL_PIECES.find(p => p.key === hanging)?.hint : stillOnly && photos.length > 1 ? '누르면 다음 사진' : null;
  const ink = full ? COLORS.darkAccent : COLORS.text;
  const caption = now?.photo ? (
      <button type="button" className="xw-link" onClick={() => setOpen(now.photo)}>
        <span className="xw-title" style={{ fontWeight: 700, color: ink }}>{now.title}</span>{now.by && ` · ${now.by}`}
      </button>
    ) : now && <span><span style={{ fontWeight: 700, color: ink }}>{now.title}</span> · {now.by}</span>;

  return (
    <section aria-label="전시장" className={full ? 'xw-full' : undefined} style={{ background: full ? COLORS.darkBg : COLORS.bg }}>
      <style>{`
        .xw-box { position: relative; width: 100%; overflow: hidden; background: ${COLORS.darkBg}; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
        .xw-short { height: calc(var(--app-vh) * 0.5); min-height: 260px; max-height: 620px; }
        @media (max-width: 767px) { .xw-short { height: calc(var(--app-vh) * 0.42); } }
        .xw-big { position: fixed; inset: 0; z-index: 900; height: auto; min-height: 0; max-height: none; touch-action: none; }
        .xw-full { position: fixed; inset: 0; display: flex; flex-direction: column; }
        .xw-full .xw-rest { flex: 1; min-height: 0; }
        .xw-full .xw-box { touch-action: none; }
        .xw-full .xw-link:focus-visible, .xw-go:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: 2px; }
        .xw-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 16px; }
        .xw-bar.xw-pick { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); }
        .xw-pieces { display: flex; justify-content: center; gap: 4px; }
        .xw-pieces a { min-height: 44px; padding: 0 14px; border-radius: 999px; display: inline-flex; align-items: center; color: ${COLORS.darkTextSub}; font-size: 14px; font-weight: 700; text-decoration: none; }
        .xw-pieces a:hover { color: ${COLORS.darkText}; }
        .xw-pieces a[aria-current] { background: ${COLORS.darkElevated}; color: ${COLORS.darkAccent}; }
        .xw-pieces a:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: -2px; }
        .xw-out { display: flex; align-items: center; justify-content: flex-end; gap: 16px; }
        .xw-sound { width: 44px; height: 44px; margin-right: -8px; padding: 0; border: none; border-radius: 22px; background: none; color: ${COLORS.darkTextSub}; display: grid; place-items: center; cursor: pointer; }
        .xw-sound:hover, .xw-sound.on { color: ${COLORS.darkAccent}; }
        .xw-sound:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: -2px; }
        .xw-tip { white-space: nowrap; }
        .xw-tip-low { display: none; }
        @media (max-width: 1159px) {
          .xw-bar.xw-pick { grid-template-columns: minmax(0, 1fr) auto; }
          .xw-pieces { grid-column: 1 / -1; grid-row: 1; }
        }
        @media (max-width: 767px) {
          .xw-out .xw-tip { display: none; }
          .xw-full .xw-link { min-height: 36px; padding: 4px 0; }
          .xw-tip-low { display: block; line-height: 18px; min-height: 18px; }
          .xw-pieces { gap: 0; }
          .xw-pieces a { flex: 1; min-width: max-content; justify-content: center; padding: 0 2px; white-space: nowrap; }
        }
        .xw-go:hover { opacity: .88; }
        .xw-still { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; animation: xwIn .9s ease both; }
        @keyframes xwIn { from { opacity: 0; } to { opacity: 1; } }
        .xw-link { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: none; border: none; padding: 8px 0; min-height: 44px; font: inherit; color: inherit; cursor: pointer; text-align: left; }
        .xw-link:hover .xw-title { text-decoration: underline; text-underline-offset: 3px; }
        .xw-link:focus-visible, .xw-more:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; border-radius: 6px; }
        .xw-close:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: 2px; }
        .xw-more:hover { background: ${COLORS.primaryTonal} !important; }
        @media (prefers-reduced-motion: reduce) { .xw-still { animation: none; } }
      `}</style>

      <div className={full ? 'xw-rest' : 'xw-short'}>
        <div ref={boxRef} className={`xw-box ${big ? 'xw-big' : ''}`} style={big ? undefined : { height: '100%' }}
          onPointerDown={noEngine ? undefined : move} onPointerMove={noEngine ? undefined : move} onPointerUp={e => { if (e.pointerType !== 'mouse') lift(e); }}
          onPointerCancel={lift} onPointerLeave={lift} onClick={stillOnly && photos.length > 1 ? next : undefined}>
          {under && under.key !== now?.key && (
            <img key={under.key} className="xw-still" src={under.src} alt="" crossOrigin="anonymous" draggable={false} />
          )}
          {now && !running && (
            <img key={now.key} className="xw-still" src={now.src} alt={`${now.title}${now.by ? `, ${now.by}` : ''}`}
              crossOrigin="anonymous" fetchPriority="high" draggable={false}
              style={stillOnly && !isSeen ? { animationPlayState: 'paused' } : undefined}
              onLoad={() => { setLoaded(true); setSeen(s => (s[1]?.key === now.key ? s : [s[1], now])); }}
              onError={() => setPhotos(list => { const rest = list.filter(p => p.key !== now.key); kept = rest.length ? rest : BASE_PHOTOS; setKey(null); return kept; })} />
          )}
          {big && (
            <button ref={closeRef} type="button" className="xw-close" onClick={e => { e.stopPropagation(); setBig(false); }} aria-label="전시장 작게 보기"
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
          minHeight: 68, fontSize: 13, color: COLORS.textMuted,
          padding: '4px calc(16px + env(safe-area-inset-right, 0px)) calc(4px + env(safe-area-inset-bottom, 0px)) calc(16px + env(safe-area-inset-left, 0px))',
        }}>
          <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {caption}
            <span className="xw-tip-low">{hint}</span>
          </div>
          {piece !== 'tour' && (
            <nav className="xw-pieces" aria-label="벽 작품">
              {WALL_PIECES.map(p => (
                <Link key={p.key} to={`/exhibitions/wall/${p.key}`} replace aria-current={p.key === piece ? 'page' : undefined}>{p.title}</Link>
              ))}
            </nav>
          )}
          <div className="xw-out">
            {hint && <span className="xw-tip">{hint}</span>}
            {ran && !stillOnly && (
              <button type="button" className={`xw-sound ${sound ? 'on' : ''}`} onClick={() => { wall.sound(!sound); setSound(!sound); }}
                aria-label={sound ? '소리 끄기' : '소리 켜기'} title={sound ? '소리 끄기' : '소리 켜기'}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
                  <path d={sound ? 'M15.5 9.2a4 4 0 0 1 0 5.6M18 6.7a7.5 7.5 0 0 1 0 10.6' : 'm15.8 9.5 5 5m0-5-5 5'} />
                </svg>
              </button>
            )}
            <button type="button" className="xw-go" onClick={onLeave} style={{
              minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', cursor: 'pointer',
              background: COLORS.darkAccent, color: COLORS.darkOnAccent, fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap',
            }}>{leave}</button>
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
          <button ref={bigRef} type="button" className="xw-more" onClick={() => setBig(true)} style={{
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
