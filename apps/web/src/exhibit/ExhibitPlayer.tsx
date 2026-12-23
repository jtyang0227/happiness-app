'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { COLORS } from '../constants/colors';
import type { ExhibitPhoto } from './playlist';
import { usePlayer, useWakeLock } from './usePlayer';

const CONTROLS_MS = 3000;

interface Props { photos: ExhibitPhoto[]; sec: number; fit: 'contain' | 'cover'; caption: boolean; onExit: () => void }

/** 전시 화면 — 사진만. 조작 버튼과 커서는 화면을 건드린 뒤 3초만 보인다 */
export default function ExhibitPlayer({ photos, sec, fit, caption, onExit }: Props) {
  const { current, paused, togglePause, go } = usePlayer(photos, sec);
  const [controls, setControls] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const touchX = useRef<number | null>(null);
  useWakeLock();

  // 겹쳐 바뀌는 동안 앞 사진을 아래에 남겨 둔다
  const [layers, setLayers] = useState<ExhibitPhoto[]>([]);
  useEffect(() => {
    if (current) setLayers((prev) => [...prev.filter((p) => p.id !== current.id).slice(-1), current]);
  }, [current]);

  const wake = useCallback(() => {
    setControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), CONTROLS_MS);
  }, []);
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target instanceof HTMLButtonElement;
      switch (e.key) {
        case 'ArrowRight': case 'MediaTrackNext': void go(1); break;
        case 'ArrowLeft': case 'MediaTrackPrevious': void go(-1); break;
        case ' ': case 'Enter': if (onButton) return; togglePause(); wake(); break;
        case 'MediaPlayPause': togglePause(); wake(); break;
        case 'Escape': case 'Backspace': case 'GoBack': onExit(); break;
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
          className="ex-photo" style={{ objectFit: fit }} />
      ))}
      {caption && current?.title && <p className="ex-caption">{current.title}</p>}
      <div className="ex-controls" style={{ opacity: controls ? 1 : 0, visibility: controls ? 'visible' : 'hidden' }}>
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
  .ex-caption { position: absolute; left: calc(28px + env(safe-area-inset-left, 0px)); bottom: calc(24px + env(safe-area-inset-bottom, 0px)); max-width: 60%; font-size: clamp(14px, 1.3vw, 24px); color: #fff; text-shadow: 0 0 6px rgba(0,0,0,0.75); }
  .ex-controls { position: absolute; left: 50%; bottom: calc(28px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: flex; background: rgba(20,20,20,0.88); border-radius: 12px; transition: opacity 0.2s; }
  .ex-controls button { min-width: 72px; height: 52px; padding: 0 16px; border: none; background: none; color: #fff; font-size: 16px; white-space: nowrap; cursor: pointer; border-radius: 12px; }
  .ex-controls button:hover { background: rgba(255,255,255,0.12); }
  .ex-controls button:focus-visible { outline: 3px solid #fff; outline-offset: -3px; }
  @media (max-width: 600px) { .ex-caption { bottom: calc(96px + env(safe-area-inset-bottom, 0px)); max-width: 85%; } }
  @media (prefers-reduced-motion: reduce) { .ex-photo { animation: none; } }
`;
