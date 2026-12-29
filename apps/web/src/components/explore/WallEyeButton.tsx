import React, { useCallback, useEffect, useRef, useState } from 'react';
import { COLORS } from '../../constants/colors';
import { toast } from '../../utils/toast';
import { canSee, type Eye, eyeTrouble, GRID, openEye, type SeenHand } from '../../utils/wallEye';

export type EyeStep = 'off' | 'wait' | 'on';

type Props = { step: EyeStep; onStep: (step: EyeStep) => void; onHands: (hands: SeenHand[]) => void };

/**
 * 몸으로 만지기 — 누르면 카메라가 몸짓만 읽어 벽을 만진다(PC). 다시 누르거나 화면을 떠나면 카메라가 꺼진다.
 * 켜져 있는 동안 옆의 작은 그림이 카메라가 보는 것(움직인 자리)만 보여 준다.
 */
export default function WallEyeButton({ step, onStep, onHands }: Props) {
  const [can] = useState(canSee);
  const eye = useRef<Eye | null>(null);
  const alive = useRef(true);
  const view = useRef<HTMLCanvasElement>(null);

  const close = useCallback(() => { eye.current?.stop(); eye.current = null; onStep('off'); }, [onStep]);
  useEffect(() => {
    alive.current = true;
    const hide = () => { if (document.hidden && eye.current) close(); };
    document.addEventListener('visibilitychange', hide);
    return () => { alive.current = false; document.removeEventListener('visibilitychange', hide); eye.current?.stop(); eye.current = null; };
  }, [close]);

  const press = async () => {
    if (step === 'on') { close(); return; }
    if (step === 'wait') return;
    onStep('wait');
    try {
      const opened = await openEye(onHands, () => { eye.current = null; onStep('off'); }, () => view.current);
      // 허용을 기다리는 사이에 화면을 떠났으면 바로 끈다
      if (!alive.current || document.hidden) { opened.stop(); if (alive.current) onStep('off'); return; }
      eye.current = opened;
      onStep('on');
    } catch (e) {
      if (!alive.current) return;
      onStep('off');
      toast(eyeTrouble(e), { kind: 'error' });
    }
  };

  if (!can) return null;
  const on = step === 'on';
  const name = on ? '몸으로 만지기 끄기' : '몸으로 만지기';
  return (
    <>
      {on && <canvas ref={view} className="xw-eye" width={GRID.w} height={GRID.h} role="img" aria-label="카메라가 읽은 움직임"
        style={{ width: 64, height: 36, borderRadius: 6, background: COLORS.darkSurface, border: `1px solid ${COLORS.darkBorder}` }} />}
      <button type="button" className={`xw-sound ${on ? 'on' : ''}`} onClick={press} aria-pressed={on} disabled={step === 'wait'}
        aria-label={name} title={on ? name : '몸으로 만지기 — 카메라로 움직임만 읽어요. 영상은 저장하지도 보내지도 않아요'}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="6.2" r="2.3" fill={on ? 'currentColor' : 'none'} />
          <path d="M4.5 5.5 8.6 11h6.8l4.1-5.5M9.2 11v9M14.8 11v9" />
          {on && <path d="M2.2 9.2A3.6 3.6 0 0 1 1.8 5M21.8 9.2a3.6 3.6 0 0 0 .4-4.2" />}
        </svg>
      </button>
    </>
  );
}
