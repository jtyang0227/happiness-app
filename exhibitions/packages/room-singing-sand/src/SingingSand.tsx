'use client';

import { useCallback, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Placard, RoomFrame, TextButton, cx, useReducedMotion, type PlacardText } from '@exhibit/ui';
import { useSand } from './useSand';

const PLACARD: PlacardText = {
  title: '노래하는 모래',
  year: '2026',
  medium: '모래언덕 계산, 낮은 음 셋, 빛 한 덩이. 4분',
  body: [
    '사막의 큰 모래언덕은 비탈이 무너질 때 운다. 마른 알갱이들이 서로 비비며 내는 소리로, 70~105Hz의 낮은 울림이다.',
    '이 방의 언덕도 그렇다. 비탈을 쓸면 모래가 무너지고, 무너지는 만큼 울린다. 왼쪽 비탈은 낮고 오른쪽 비탈은 높다. 여럿이 함께 쓸면 화음이 된다.',
    '손을 떼면 언덕은 천천히 처음 모양으로 돌아온다. 천장의 빛은 4분에 한 번 방을 지나간다.',
  ],
};

export function SingingSand({ exit, still }: { exit: ReactNode; /** 그릴 수 없는 기기에서 보여 줄 그림 */ still: string }) {
  const [about, setAbout] = useState(false);
  const [loud, setLoud] = useState(false);
  const [swept, setSwept] = useState(false);
  const [tone, setTone] = useState<number | null>(null);
  const calm = useReducedMotion();
  const onTone = useCallback((hz: number | null) => setTone(hz), []);
  const { canvas, state, hands } = useSand({ calm, loud, onTone });
  const drawable = state !== 'unsupported';

  /** 화면 좌표: 가운데가 0, 세로가 -1~1, 위가 1 */
  const place = (e: ReactPointerEvent): [number, number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [e.pointerId, ((e.clientX - box.left) * 2 - box.width) / box.height, 1 - ((e.clientY - box.top) * 2) / box.height];
  };
  const onDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    hands.down(...place(e));
    setSwept(true);
  };

  return (
    <RoomFrame
      overlay
      header={<>{exit}<TextButton aria-expanded={about} onClick={() => setAbout(!about)}>{about ? '설명 닫기' : '작품 설명'}</TextButton></>}
      controls={drawable && (
        <>
          <TextButton onClick={() => { hands.sweep(); setSwept(true); }}>비탈 쓸기</TextButton>
          <TextButton className="ml-auto" onClick={() => setLoud(!loud)}>{loud ? '소리 끄기' : '소리 켜기'}</TextButton>
        </>
      )}
    >
      <div className="absolute inset-0 overflow-hidden bg-ink select-none">
        {drawable ? (
          <canvas
            ref={canvas}
            role="img"
            aria-label="둥근 콘크리트 방 안의 커다란 모래언덕. 천장의 구멍으로 빛이 든다. 비탈을 쓸면 모래가 무너진다."
            className={cx(
              'block size-full cursor-grab touch-none transition-opacity duration-1000 active:cursor-grabbing motion-reduce:transition-none',
              state === 'ready' ? 'opacity-100' : 'opacity-0',
            )}
            onPointerDown={onDown}
            onPointerMove={(e) => hands.move(...place(e))}
            onPointerUp={(e) => hands.up(e.pointerId)}
            onPointerCancel={(e) => hands.up(e.pointerId)}
            onContextMenu={(e) => e.preventDefault()}
          />
        ) : <img src={still} alt="둥근 방 안의 모래언덕에 빛이 한 덩이 내려앉아 있다." className="size-full object-cover" />}

        {/* 빛이 아래까지 내려와도 글자가 읽히게 */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-linear-to-t from-ink/80 to-transparent" />
        <p className="pointer-events-none absolute bottom-[calc(3.25rem+env(safe-area-inset-bottom))] left-5 text-sm leading-6 text-paper/90 text-shadow-[0_0_6px_var(--color-ink),0_0_2px_var(--color-ink)] md:left-8">
          {drawable && !swept && <span className="block">비탈을 손으로 쓸어 보세요</span>}
          {drawable && loud && (tone === null
            ? <span className="block">모래가 쉬고 있다</span>
            : <span className="block"><span className="font-mono tabular-nums">{Math.round(tone)}</span>Hz로 울린다</span>)}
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
