import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '../../utils/toast';
import { canTilt, openTilt, type Roll, type Tilt, tiltTrouble } from '../../utils/wallTilt';

export type TiltStep = 'off' | 'wait' | 'on';

type Props = { step: TiltStep; onStep: (step: TiltStep) => void; size: () => [number, number]; onRoll: (at: Roll | null) => void };

/** 기울여 만지기 — 휴대폰을 기울이면 구슬이 굴러 벽을 만진다(휴대폰). 다시 누르거나 화면을 떠나면 멈춘다. */
export default function WallTiltButton({ step, onStep, size, onRoll }: Props) {
  const [can] = useState(canTilt);
  const tilt = useRef<Tilt | null>(null);
  const alive = useRef(true);

  const close = useCallback(() => { tilt.current?.stop(); tilt.current = null; onStep('off'); }, [onStep]);
  useEffect(() => {
    alive.current = true;
    const hide = () => { if (document.hidden && tilt.current) close(); };
    document.addEventListener('visibilitychange', hide);
    return () => { alive.current = false; document.removeEventListener('visibilitychange', hide); tilt.current?.stop(); tilt.current = null; };
  }, [close]);

  const press = async () => {
    if (step === 'on') { close(); return; }
    if (step === 'wait') return;
    onStep('wait');
    try {
      const opened = await openTilt(size, onRoll);
      if (!alive.current || document.hidden) { opened.stop(); if (alive.current) onStep('off'); return; }
      tilt.current = opened;
      onStep('on');
    } catch (e) {
      if (!alive.current) return;
      onStep('off');
      toast(tiltTrouble(e), { kind: 'error' });
    }
  };

  if (!can) return null;
  const on = step === 'on';
  const name = on ? '기울여 만지기 끄기' : '기울여 만지기';
  return (
    <button type="button" className={`xw-sound ${on ? 'on' : ''}`} onClick={press} aria-pressed={on} disabled={step === 'wait'} aria-label={name} title={name}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <g transform="rotate(20 12 12)">
          <rect x="7.6" y="4" width="8.8" height="16" rx="2.2" />
          <circle cx="13" cy="15.6" r="1.5" fill="currentColor" stroke="none" />
        </g>
        <path d="M3.2 14.6a9 9 0 0 1 .5-6.4M20.8 9.4a9 9 0 0 1-.5 6.4" />
      </svg>
    </button>
  );
}
