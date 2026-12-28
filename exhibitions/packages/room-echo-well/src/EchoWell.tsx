'use client';

import { useCallback, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Placard, RoomFrame, TextButton, cx, useReducedMotion, type PlacardText } from '@exhibit/ui';
import { times } from './answer';
import { useWell } from './useWell';

const PLACARD: PlacardText = {
  title: '소리로 보는 방',
  year: '2026',
  medium: '계단 우물 계산, 메아리, 필름 알갱이. 두드리는 동안',
  body: [
    '빛이 없는 계단 우물이다. 소리를 내면 소리가 닿은 곳만 잠깐 보인다. 아래를 두드리면 낮은 소리가 성긴 줄로, 위를 두드리면 높은 소리가 촘촘한 줄로 퍼진다.',
    '줄무늬는 옛 영화 필름이 소리를 새기던 방식에서 왔다. 소리가 클수록 흰 줄이 굵다. 눈으로 따라갈 수 있게 소리를 실제보다 스물여섯 배 느리게 퍼뜨린다.',
    '누군가 계단을 돌고 있다. 두드리면 걸음을 멈추고 듣다가, 같은 장단으로 답한다.',
  ],
};

export function EchoWell({ exit, still }: { exit: ReactNode; /** 그릴 수 없는 기기에서 보여 줄 그림 */ still: string }) {
  const [about, setAbout] = useState(false);
  const [loud, setLoud] = useState(false);
  const [knocked, setKnocked] = useState(false);
  const [answered, setAnswered] = useState<number | null>(null);
  const calm = useReducedMotion();
  const onAnswer = useCallback((count: number) => setAnswered(count), []);
  const { canvas, state, hands } = useWell({ calm, loud, onAnswer });
  const drawable = state !== 'unsupported';

  /** 화면 좌표: 가운데가 0, 세로가 -1~1, 위가 1 */
  const place = (e: ReactPointerEvent): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - box.left) * 2 - box.width) / box.height, 1 - ((e.clientY - box.top) * 2) / box.height];
  };
  const heard = () => { setKnocked(true); setAnswered(null); };
  const onDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    hands.knock(...place(e));
    heard();
  };

  return (
    <RoomFrame
      overlay
      header={<>{exit}<TextButton aria-expanded={about} onClick={() => setAbout(!about)}>{about ? '설명 닫기' : '작품 설명'}</TextButton></>}
      controls={drawable && (
        <>
          <TextButton onClick={() => { hands.clap(); heard(); }}>손뼉 치기</TextButton>
          <TextButton className="ml-auto" onClick={() => setLoud(!loud)}>{loud ? '소리 끄기' : '소리 켜기'}</TextButton>
        </>
      )}
    >
      <div className="absolute inset-0 overflow-hidden bg-ink select-none">
        {drawable ? (
          <canvas
            ref={canvas}
            role="img"
            aria-label="빛이 없는 네모난 계단 우물. 두드리면 흰 줄무늬가 퍼지며 계단과 기둥이 잠깐 드러난다. 계단을 도는 사람이 있다."
            className={cx(
              'block size-full cursor-crosshair touch-none transition-opacity duration-1000 motion-reduce:transition-none',
              state === 'ready' ? 'opacity-100' : 'opacity-0',
            )}
            onPointerDown={onDown}
            onPointerMove={(e) => { if (e.buttons) hands.scratch(...place(e)); }}
            onContextMenu={(e) => e.preventDefault()}
          />
        ) : <img src={still} alt="어두운 계단 우물에 흰 줄무늬가 퍼지며 계단과 기둥이 드러나 있다." className="size-full object-cover" />}

        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-linear-to-b from-ink to-transparent" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-linear-to-t from-ink/80 to-transparent" />
        <p aria-live="polite" className="pointer-events-none absolute bottom-[calc(3.25rem+env(safe-area-inset-bottom))] left-5 text-sm leading-6 text-paper/90 text-shadow-[0_0_6px_var(--color-ink),0_0_2px_var(--color-ink)] md:left-8">
          {drawable && !knocked && '어두운 곳을 두드려 보세요'}
          {drawable && answered !== null && `누군가 ${times(answered)} 답했다`}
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
