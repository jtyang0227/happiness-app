'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { COLORS } from '../constants/colors';
import type { ExhibitPhoto } from './playlist';
import { hangFrames, layFor, type Frame, type Hang, type Lay } from './frames';
import type { SaveProgress } from './store';
import { serverNow } from './clock';
import { dayKey, shuffleByDay } from './order';
import { qrMatrix, qrPath } from './qr';
import { usePlayer, usePlayLog, useWakeLock } from './usePlayer';

const CONTROLS_MS = 3000;

interface Props {
  /** 이 기기 재생 기록을 적을 이름 */
  profileName: string;
  /** 이어 걸 묶음들 — 작업 여러 개, 또는 모든 사진 하나 */
  hangs: Hang[];
  /** 시간표로 거는 것이 바뀌면 달라지는 값 */
  listKey: string;
  sec: number;
  fit: 'contain' | 'cover';
  caption: boolean;
  artist: string;
  shuffle: boolean;
  move: boolean;
  pair: boolean;
  intro: boolean;
  wall: 'dark' | 'white';
  /** QR에 담을 작가 페이지 경로. 없으면 QR을 그리지 않는다 */
  qrLink: string | null;
  sync: boolean;
  progress: SaveProgress | null;
  onExit: () => void;
}

/** 화면을 건드린 뒤 3초만 true */
function useControls() {
  const [controls, setControls] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const wake = useCallback(() => {
    setControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), CONTROLS_MS);
  }, []);
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  return { controls, wake };
}

const EXIT_KEYS = ['Escape', 'Backspace', 'GoBack'];

/** 오늘 날짜(서버 시계 기준). 자정이 지나면 바뀐다 */
function useDay(on: boolean) {
  const [day, setDay] = useState(() => dayKey(new Date(serverNow())));
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => setDay(dayKey(new Date(serverNow()))), 30_000);
    return () => clearInterval(t);
  }, [on]);
  return day;
}

/** 두 장을 놓을 방향 — 화면을 돌리거나 창 크기를 바꾸면 다시 잰다. 전시 화면은 브라우저에서만 그려져서 처음부터 창 크기를 읽어도 된다 */
function useLay(on: boolean): Lay {
  const measure = () => (typeof window === 'undefined' ? null : layFor(window.innerWidth, window.innerHeight));
  const [lay, setLay] = useState<Lay>(measure);
  useEffect(() => {
    const onResize = () => setLay(measure());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return on ? lay : null;
}

/** 두 장 묶음은 가운데로 붙여 한 쌍처럼 보이게 */
const TOWARD: Record<'row' | 'column', [string, string]> = { row: ['right center', 'left center'], column: ['center bottom', 'center top'] };

/** 천천히 움직이기 — '전부 보이게'는 잘리지 않게 조금 작게 시작해 꽉 차게, '화면 채우기'는 꽉 찬 데서 조금 더 크게. 사진마다 방향을 번갈아 */
function drift(photo: ExhibitPhoto, fit: 'contain' | 'cover', sec: number): CSSProperties {
  const [small, large] = fit === 'cover' ? [1, 1.06] : [0.955, 1];
  const [from, to] = photo.id % 2 === 0 ? [small, large] : [large, small];
  return { '--ex-from': from, '--ex-to': to, '--ex-dur': `${sec + 2}s` } as CSSProperties;
}

/** 시간표의 '화면 끄기' — 완전히 검은 화면. 기기는 깨어 있다가 다음 시간에 다시 튼다 */
export function ExhibitRest({ onExit }: { onExit: () => void }) {
  const { controls, wake } = useControls();
  useWakeLock();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (EXIT_KEYS.includes(e.key)) { e.preventDefault(); onExit(); } else wake(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wake, onExit]);
  return (
    <section aria-label="쉬는 시간" onMouseMove={wake} onTouchStart={wake}
      style={{ position: 'fixed', inset: 0, background: '#000', cursor: controls ? 'default' : 'none' }}>
      <style>{CSS}</style>
      <div className="ex-controls" style={{ opacity: controls ? 1 : 0, visibility: controls ? 'visible' : 'hidden' }}>
        <p className="ex-note">쉬는 시간이에요. 시간표에 맞춰 다시 켜져요</p>
        <button type="button" onClick={onExit}>끝내기</button>
      </div>
    </section>
  );
}

/** 전시 화면 — 사진만. 조작 버튼과 커서는 화면을 건드린 뒤 3초만 보인다 */
export default function ExhibitPlayer({ profileName, hangs, listKey, sec, fit, caption, artist, shuffle, move, pair, intro, wall, qrLink, sync, progress, onExit }: Props) {
  const day = useDay(shuffle);
  const lay = useLay(pair);
  const frames = useMemo(
    () => hangFrames(hangs, lay, intro, shuffle ? (photos) => shuffleByDay(photos, day) : undefined),
    [hangs, shuffle, day, lay, intro],
  );
  const chapters = hangs.length > 1;   // 여러 작업을 이으면 이름 장이 섹션 제목이 된다 — 작업 제목이 크게
  const log = usePlayLog(profileName);
  const { current, paused, togglePause, go } = usePlayer(frames, sec, sync, `${listKey}/${lay}`, log.miss);
  const titles = current?.photos.map((p) => p.title).filter(Boolean).join(' · ') ?? '';
  const credit = [artist, current?.work].filter(Boolean).join(', ');
  const qr = useMemo(() => {
    const matrix = qrLink ? qrMatrix(window.location.origin + qrLink) : null;
    return matrix && qrPath(matrix);
  }, [qrLink]);
  const { controls, wake } = useControls();
  const touchX = useRef<number | null>(null);
  useWakeLock();

  // 겹쳐 바뀌는 동안 앞 장을 아래에 남겨 둔다
  const [layers, setLayers] = useState<Frame[]>([]);
  useEffect(() => {
    if (!current) return;
    setLayers((prev) => [...prev.filter((p) => p.id !== current.id).slice(-1), current]);
    log.shown();
  }, [current, log]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target instanceof HTMLButtonElement;
      if (EXIT_KEYS.includes(e.key)) { e.preventDefault(); onExit(); return; }
      switch (e.key) {
        case 'ArrowRight': case 'MediaTrackNext': void go(1); break;
        case 'ArrowLeft': case 'MediaTrackPrevious': void go(-1); break;
        case ' ': case 'Enter': if (onButton) return; togglePause(); wake(); break;
        case 'MediaPlayPause': togglePause(); wake(); break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, togglePause, wake, onExit]);

  return (
    <section
      aria-label="전시 중"
      onMouseMove={wake}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; wake(); }}
      onTouchEnd={(e) => {
        const dx = touchX.current === null ? 0 : e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) void go(dx < 0 ? 1 : -1);
      }}
      className={`ex-stage${wall === 'white' ? ' ex-white' : ''}${caption ? ' ex-cap' : ''}${qr ? ' ex-hasqr' : ''}`}
      style={{ position: 'fixed', inset: 0, overflow: 'hidden', cursor: controls ? 'default' : 'none', touchAction: 'none' }}
    >
      <style>{CSS}</style>
      {/* 판(ex-layer)이 화면을 다 덮고, 사진은 그 안에서만 움직인다 — 사진이 작아져도 앞 장이 가장자리로 비치지 않는다 */}
      {layers.map((f) => (
        <div key={f.id} className="ex-layer" aria-hidden={f.id !== current?.id}>
          {f.photos.length === 0 ? (
            <div className="ex-intro">
              <p>{(chapters && f.work) || artist}</p>
              {f.work && <small>{chapters ? artist : f.work}</small>}
            </div>
          ) : (
            <div className={`ex-inner${lay === 'column' && f.photos.length === 2 ? ' ex-column' : ''}${move ? ' ex-move' : ''}`}
              style={move ? drift(f.photos[0], fit, sec) : undefined}>
              {f.photos.map((p, i) => (
                <img key={p.id} src={p.src} alt={p.title || '전시 사진'} draggable={false} className="ex-photo"
                  style={{ objectFit: fit, objectPosition: f.photos.length === 2 && lay ? TOWARD[lay][i] : undefined }} />
              ))}
            </div>
          )}
        </div>
      ))}
      {caption && current && current.photos.length > 0 && (titles || credit) && (
        <p className="ex-caption">
          {titles && <span>{titles}</span>}
          {credit && <small>{credit}</small>}
        </p>
      )}
      {qr && (
        <div className="ex-qr">
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="작가 페이지로 가는 QR 코드" shapeRendering="crispEdges">
            <path d={qr.d} fill="#000" />
          </svg>
          <span>작가 페이지</span>
        </div>
      )}
      <div className="ex-controls" style={{ opacity: controls ? 1 : 0, visibility: controls ? 'visible' : 'hidden' }}>
        {progress && (
          <p className="ex-note">
            {progress.done ? `사진 ${progress.saved}장 저장됨. 인터넷이 끊겨도 계속 나와요` : `이 기기에 사진 저장 중 ${progress.saved}/${progress.total}`}
            {progress.done && progress.saved < progress.total && ` (${progress.total - progress.saved}장은 저장하지 못했어요)`}
          </p>
        )}
        <button type="button" onClick={() => void go(-1)}>이전</button>
        <button type="button" onClick={togglePause}>{paused ? '이어서' : '멈춤'}</button>
        <button type="button" onClick={() => void go(1)}>다음</button>
        <button type="button" onClick={onExit}>끝내기</button>
      </div>
    </section>
  );
}

const INSET = 'clamp(16px, 5vmin, 80px)';
const LABEL = 'clamp(52px, 7vmin, 100px)';   // 흰 벽에서 설명판이 사진 아래 여백에 놓이는 높이
const QR_PHONE = '140px';                    // 휴대폰에서 위로 올라간 QR 판(위 16 + 판 약 108) 아래 여백까지
const CSS = `
  .ex-stage { --ex-wall: ${COLORS.darkBg}; --ex-inset: 0px; background: var(--ex-wall); }
  .ex-white { --ex-wall: ${COLORS.fill}; --ex-inset: ${INSET}; }
  .ex-layer { position: absolute; inset: 0; background: var(--ex-wall); animation: exFade 1.2s ease both; }
  @keyframes exFade { from { opacity: 0; } to { opacity: 1; } }
  .ex-inner { position: absolute; inset: var(--ex-inset); display: flex; gap: clamp(6px, 1.2vmin, 20px); }
  .ex-white.ex-cap .ex-inner { bottom: calc(var(--ex-inset) + ${LABEL}); }
  .ex-column { flex-direction: column; }
  .ex-photo { flex: 1 1 0; min-width: 0; min-height: 0; height: 100%; }
  .ex-column .ex-photo { height: auto; width: 100%; }
  .ex-move { animation: exDrift var(--ex-dur) linear both; }
  @keyframes exDrift { from { transform: scale(var(--ex-from)); } to { transform: scale(var(--ex-to)); } }
  .ex-intro { position: absolute; inset: 0; display: grid; align-content: center; gap: 0.5em; padding: 0 9vw; font-size: clamp(30px, 5.2vw, 104px); color: ${COLORS.darkText}; word-break: keep-all; }
  .ex-intro p { font-weight: 700; line-height: 1.15; letter-spacing: -0.01em; }
  .ex-intro small { font-size: 0.36em; line-height: 1.4; color: ${COLORS.darkTextSub}; }
  .ex-white .ex-intro { color: ${COLORS.text}; }
  .ex-white .ex-intro small { color: ${COLORS.textSecondary}; }
  .ex-caption { position: absolute; left: calc(28px + env(safe-area-inset-left, 0px)); bottom: calc(24px + env(safe-area-inset-bottom, 0px)); max-width: 60%; display: grid; gap: 2px; font-size: clamp(14px, 1.3vw, 24px); line-height: 1.4; color: #fff; text-shadow: 0 0 6px rgba(0,0,0,0.75); word-break: keep-all; }
  .ex-caption small { font-size: 0.8em; color: rgba(255,255,255,0.82); }
  .ex-white .ex-caption { left: calc(var(--ex-inset) + env(safe-area-inset-left, 0px)); bottom: calc(var(--ex-inset) * 0.55 + env(safe-area-inset-bottom, 0px)); color: ${COLORS.text}; text-shadow: none; }
  .ex-white .ex-caption small { color: ${COLORS.textSecondary}; }
  .ex-qr { position: absolute; right: calc(24px + env(safe-area-inset-right, 0px)); bottom: calc(24px + env(safe-area-inset-bottom, 0px)); width: clamp(84px, 8vw, 168px); background: #fff; color: #111; text-align: center; }
  .ex-white .ex-qr { outline: 1px solid ${COLORS.border}; }
  .ex-qr svg { display: block; width: 100%; height: auto; }
  .ex-qr span { display: block; padding: 0 4px 7px; margin-top: -3px; font-size: clamp(11px, 0.85vw, 17px); font-weight: 600; white-space: nowrap; }
  .ex-controls { position: absolute; left: 50%; bottom: calc(28px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; width: max-content; max-width: calc(100% - 32px); background: rgba(20,20,20,0.88); border-radius: 12px; transition: opacity 0.2s; }
  .ex-note { flex-basis: 100%; padding: 12px 18px 2px; text-align: center; font-size: 14px; color: rgba(255,255,255,0.78); word-break: keep-all; }
  .ex-controls button { min-width: 72px; height: 52px; padding: 0 16px; border: none; background: none; color: #fff; font-size: 16px; white-space: nowrap; cursor: pointer; border-radius: 12px; }
  .ex-controls button:hover { background: rgba(255,255,255,0.12); }
  .ex-controls button:focus-visible { outline: 3px solid #fff; outline-offset: -3px; }
  @media (max-width: 600px) {
    .ex-caption, .ex-white .ex-caption { bottom: calc(96px + env(safe-area-inset-bottom, 0px)); max-width: 85%; }
    .ex-white.ex-cap .ex-inner { bottom: calc(96px + ${LABEL}); }
    .ex-qr { bottom: auto; top: calc(16px + env(safe-area-inset-top, 0px)); right: calc(16px + env(safe-area-inset-right, 0px)); }
    /* 흰 벽에서는 사진이 여백 안에 걸리므로, 위로 올라간 QR 판 아래에서 시작한다 */
    .ex-white.ex-hasqr .ex-inner { top: calc(${QR_PHONE} + env(safe-area-inset-top, 0px)); }
  }
  @media (prefers-reduced-motion: reduce) { .ex-layer, .ex-move { animation: none; } }
`;
