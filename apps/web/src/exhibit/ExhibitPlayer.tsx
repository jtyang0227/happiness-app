'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { COLORS } from '../constants/colors';
import type { ExhibitPhoto } from './playlist';
import type { SaveProgress } from './store';
import { serverNow } from './clock';
import { dayKey, shuffleByDay } from './order';
import { qrMatrix, qrPath } from './qr';
import { usePlayer, useWakeLock } from './usePlayer';

const CONTROLS_MS = 3000;

interface Props {
  photos: ExhibitPhoto[];
  /** 시간표로 거는 것이 바뀌면 달라지는 값 */
  listKey: string;
  sec: number;
  fit: 'contain' | 'cover';
  caption: boolean;
  /** 설명판 둘째 줄 — 작가 이름(작업을 걸면 작업 제목도) */
  credit: string;
  shuffle: boolean;
  move: boolean;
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
export default function ExhibitPlayer({ photos, listKey, sec, fit, caption, credit, shuffle, move, qrLink, sync, progress, onExit }: Props) {
  const day = useDay(shuffle);
  const ordered = useMemo(() => (shuffle ? shuffleByDay(photos, day) : photos), [photos, shuffle, day]);
  const { current, paused, togglePause, go } = usePlayer(ordered, sec, sync, listKey);
  const qr = useMemo(() => {
    const matrix = qrLink ? qrMatrix(window.location.origin + qrLink) : null;
    return matrix && qrPath(matrix);
  }, [qrLink]);
  const { controls, wake } = useControls();
  const touchX = useRef<number | null>(null);
  useWakeLock();

  // 겹쳐 바뀌는 동안 앞 사진을 아래에 남겨 둔다
  const [layers, setLayers] = useState<ExhibitPhoto[]>([]);
  useEffect(() => {
    if (current) setLayers((prev) => [...prev.filter((p) => p.id !== current.id).slice(-1), current]);
  }, [current]);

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
      style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: COLORS.darkBg, cursor: controls ? 'default' : 'none', touchAction: 'none' }}
    >
      <style>{CSS}</style>
      {layers.map((p) => (
        <img key={p.id} src={p.src} alt={p.title || '전시 사진'} aria-hidden={p.id !== current?.id} draggable={false}
          className={move ? 'ex-photo ex-move' : 'ex-photo'} style={{ objectFit: fit, ...(move ? drift(p, fit, sec) : null) }} />
      ))}
      {caption && current && (current.title || credit) && (
        <p className="ex-caption">
          {current.title && <span>{current.title}</span>}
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

const CSS = `
  .ex-photo { position: absolute; inset: 0; width: 100%; height: 100%; background: ${COLORS.darkBg}; animation: exFade 1.2s ease both; }
  @keyframes exFade { from { opacity: 0; } to { opacity: 1; } }
  .ex-move { animation: exFade 1.2s ease both, exDrift var(--ex-dur) linear both; }
  @keyframes exDrift { from { transform: scale(var(--ex-from)); } to { transform: scale(var(--ex-to)); } }
  .ex-caption { position: absolute; left: calc(28px + env(safe-area-inset-left, 0px)); bottom: calc(24px + env(safe-area-inset-bottom, 0px)); max-width: 60%; display: grid; gap: 2px; font-size: clamp(14px, 1.3vw, 24px); line-height: 1.4; color: #fff; text-shadow: 0 0 6px rgba(0,0,0,0.75); word-break: keep-all; }
  .ex-caption small { font-size: 0.8em; color: rgba(255,255,255,0.82); }
  .ex-qr { position: absolute; right: calc(24px + env(safe-area-inset-right, 0px)); bottom: calc(24px + env(safe-area-inset-bottom, 0px)); width: clamp(84px, 8vw, 168px); background: #fff; color: #111; text-align: center; }
  .ex-qr svg { display: block; width: 100%; height: auto; }
  .ex-qr span { display: block; padding: 0 4px 7px; margin-top: -3px; font-size: clamp(11px, 0.85vw, 17px); font-weight: 600; white-space: nowrap; }
  .ex-controls { position: absolute; left: 50%; bottom: calc(28px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; width: max-content; max-width: calc(100% - 32px); background: rgba(20,20,20,0.88); border-radius: 12px; transition: opacity 0.2s; }
  .ex-note { flex-basis: 100%; padding: 12px 18px 2px; text-align: center; font-size: 14px; color: rgba(255,255,255,0.78); word-break: keep-all; }
  .ex-controls button { min-width: 72px; height: 52px; padding: 0 16px; border: none; background: none; color: #fff; font-size: 16px; white-space: nowrap; cursor: pointer; border-radius: 12px; }
  .ex-controls button:hover { background: rgba(255,255,255,0.12); }
  .ex-controls button:focus-visible { outline: 3px solid #fff; outline-offset: -3px; }
  @media (max-width: 600px) {
    .ex-caption { bottom: calc(96px + env(safe-area-inset-bottom, 0px)); max-width: 85%; }
    .ex-qr { bottom: auto; top: calc(16px + env(safe-area-inset-top, 0px)); right: calc(16px + env(safe-area-inset-right, 0px)); }
  }
  @media (prefers-reduced-motion: reduce) { .ex-photo, .ex-move { animation: none; } }
`;
