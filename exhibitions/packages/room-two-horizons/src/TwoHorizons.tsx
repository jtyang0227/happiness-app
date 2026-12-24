'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Choice, Placard, RoomFrame, TextButton, cx, useReducedMotion, type PlacardText } from '@exhibit/ui';
import { MOMENTS, type MomentKey } from './scene';
import { useHorizons, type Reading } from './useHorizons';

const PLACARD: PlacardText = {
  title: '마주 보는 두 지평선',
  year: '2026',
  medium: '도시 불빛 지도, 해가 뜨는 방향, 셰이더 한 장. 3분',
  body: [
    '같은 지구 둘이 위아래로 마주 본다. 맞닿으려는 자리는 둘 다 서울이다. 고개를 들면 머리 위에도 같은 도시의 불빛이 있다.',
    '둘은 다가오지만 부딪히지 않는다. 틈이 다 닫힐 즈음 빛이 새어 나오고, 해 뜨는 지평선 하나만 남는다. 바라보는 쪽은 오늘 서울에서 해가 뜨는 방향이다.',
  ],
};

/** 단추나 화살표 키를 한 번 누를 때 옮기는 만큼(초) */
const STEP = 10;

export function TwoHorizons({ exit, assets }: { exit: ReactNode; /** 지구 그림과 멈춘 장면이 있는 주소 */ assets: string }) {
  const [about, setAbout] = useState(false);
  const [moment, setMoment] = useState<MomentKey>('between');
  const [reading, setReading] = useState<Reading | null>(null);
  const reduced = useReducedMotion();
  const at = MOMENTS.find((m) => m.value === moment)!.at;

  const onRead = useCallback((next: Reading) => {
    setReading((prev) => (prev && prev.km === next.km && prev.alone === next.alone ? prev : next));
  }, []);
  const { canvas, state, reach } = useHorizons({ assets, stillAt: reduced ? at : null, onRead });
  const still = reduced || state === 'unsupported';
  const now: Reading | null = state === 'unsupported' ? null : reading;

  useEffect(() => {
    if (still) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      reach.by(e.key === 'ArrowUp' ? -STEP : STEP);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [still, reach]);

  // 위쪽을 잡았으면 위로, 아래쪽을 잡았으면 아래로 끌 때 벌어진다
  const drag = useRef<{ y: number; side: 1 | -1 } | null>(null);
  const onDown = (e: ReactPointerEvent) => {
    if (still) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = e.currentTarget.getBoundingClientRect();
    drag.current = { y: e.clientY, side: e.clientY < box.top + box.height / 2 ? 1 : -1 };
    reach.hold(true);
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    reach.by(((e.clientY - d.y) * d.side * 110) / e.currentTarget.clientHeight);
    d.y = e.clientY;
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    reach.hold(false);
  };

  return (
    <RoomFrame
      overlay
      header={<>{exit}<TextButton aria-expanded={about} onClick={() => setAbout(!about)}>{about ? '설명 닫기' : '작품 설명'}</TextButton></>}
      controls={still
        ? <Choice label="장면" value={moment} options={MOMENTS} onChange={setMoment} />
        : (
          <>
            <TextButton onClick={() => reach.by(-STEP)}>벌리기</TextButton>
            <TextButton onClick={() => reach.by(STEP)}>모으기</TextButton>
          </>
        )}
    >
      <div className="absolute inset-0 overflow-hidden bg-black select-none">
        <canvas
          ref={canvas}
          role="img"
          aria-label="위아래로 마주 본 두 지구의 밤. 틈이 좁아지다가 해 뜨는 지평선 하나가 남는다."
          className={cx(
            'block size-full transition-opacity duration-1000 motion-reduce:transition-none',
            !still && 'cursor-ns-resize touch-none',
            state === 'ready' ? 'opacity-100' : 'opacity-0',
          )}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
        {state === 'unsupported' && (
          <img src={`${assets}/${moment}.jpg`} alt="" className="absolute inset-0 size-full object-cover" />
        )}

        <p className={cx(
          'pointer-events-none absolute bottom-[calc(3.25rem+env(safe-area-inset-bottom))] left-5 text-sm leading-6 text-paper/80 text-shadow-[0_0_6px_var(--color-ink)] transition-opacity duration-1000 ease-room md:left-8',
          now && !now.alone ? 'opacity-100' : 'opacity-0',
        )}>
          두 지평선 사이 <span className="font-mono tabular-nums">{(now?.km ?? 0).toLocaleString('ko-KR')}</span>km
        </p>
        <p className={cx(
          'pointer-events-none absolute inset-x-6 top-[22%] text-center font-serif text-2xl leading-relaxed break-keep text-paper transition-opacity duration-[2500ms] ease-room md:text-4xl',
          now?.alone ? 'opacity-100' : 'opacity-0',
        )} aria-hidden={!now?.alone}>
          지평선은 하나만 남는다
        </p>
      </div>
      {about && (
        <div className="absolute inset-0 overflow-y-auto bg-ink/90 px-5 py-16 md:px-8 md:py-20">
          <Placard text={PLACARD} />
        </div>
      )}
    </RoomFrame>
  );
}
