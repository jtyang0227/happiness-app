'use client';

import { useCallback, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Choice, Placard, RoomFrame, TextButton, cx, useReducedMotion, type PlacardText } from '@exhibit/ui';
import { MOMENTS, type MomentKey } from './scene';
import { useHorizons, type Reading } from './useHorizons';

const PLACARD: PlacardText = {
  title: '마주 보는 두 지평선',
  year: '2026',
  medium: '도시 불빛 지도, 해가 뜨는 방향, 셰이더 한 장. 3분',
  body: [
    '같은 지구 둘이 위아래로 마주 본다. 맞닿으려는 자리는 둘 다 서울이다. 고개를 들면 머리 위에도 같은 도시의 불빛이 있다.',
    '땅을 꾹 누르면 도시의 불빛이 손끝에 모인다. 던지면 건너편 지구에 내려앉아 둘레의 도시를 밝힌다. 그렇게 띄운 불빛은 마지막 하늘에서 별이 된다.',
    '둘은 다가오지만 부딪히지 않는다. 틈이 다 닫힐 즈음 빛이 새어 나오고, 해 뜨는 지평선 하나만 남는다. 바라보는 쪽은 오늘 서울에서 해가 뜨는 방향이다.',
  ],
};

export function TwoHorizons({ exit, assets }: { exit: ReactNode; /** 지구 그림과 멈춘 장면이 있는 주소 */ assets: string }) {
  const [about, setAbout] = useState(false);
  const [moment, setMoment] = useState<MomentKey>('between');
  const [reading, setReading] = useState<Reading | null>(null);
  const reduced = useReducedMotion();
  const at = MOMENTS.find((m) => m.value === moment)!.at;

  const onRead = useCallback((next: Reading) => {
    setReading((prev) => (prev && prev.km === next.km && prev.alone === next.alone && prev.sent === next.sent ? prev : next));
  }, []);
  const { canvas, state, fingers } = useHorizons({ assets, stillAt: reduced ? at : null, onRead });
  const still = reduced || state === 'unsupported';
  const now: Reading | null = state === 'unsupported' ? null : reading;
  const sent = now?.sent ?? 0;

  /** 화면 좌표: 가운데가 0, 세로가 -1~1, 위가 1 */
  const place = (e: ReactPointerEvent): [number, number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [e.pointerId, ((e.clientX - box.left) * 2 - box.width) / box.height, 1 - ((e.clientY - box.top) * 2) / box.height];
  };
  const onDown = (e: ReactPointerEvent) => {
    if (still || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.down(...place(e));
  };

  return (
    <RoomFrame
      overlay
      header={<>{exit}<TextButton aria-expanded={about} onClick={() => setAbout(!about)}>{about ? '설명 닫기' : '작품 설명'}</TextButton></>}
      controls={still
        ? <Choice label="장면" value={moment} options={MOMENTS} onChange={setMoment} />
        : <TextButton onClick={fingers.send}>불빛 띄우기</TextButton>}
    >
      <div className="absolute inset-0 overflow-hidden bg-black select-none">
        <canvas
          ref={canvas}
          role="img"
          aria-label="위아래로 마주 본 두 지구의 밤. 틈이 좁아지다가 해 뜨는 지평선 하나가 남는다."
          className={cx(
            'block size-full transition-opacity duration-1000 motion-reduce:transition-none',
            !still && 'cursor-grab active:cursor-grabbing touch-none',
            state === 'ready' ? 'opacity-100' : 'opacity-0',
          )}
          onPointerDown={onDown}
          onPointerMove={(e) => fingers.move(...place(e))}
          onPointerUp={(e) => fingers.up(e.pointerId)}
          onPointerCancel={(e) => fingers.up(e.pointerId)}
          onPointerLeave={fingers.leave}
          // 휴대폰에서 꾹 누를 때 메뉴가 뜨지 않게
          onContextMenu={(e) => { if (!still) e.preventDefault(); }}
        />
        {state === 'unsupported' && (
          <img src={`${assets}/${moment}.jpg`} alt="" className="absolute inset-0 size-full object-cover" />
        )}

        <p className={cx(
          'pointer-events-none absolute bottom-[calc(3.25rem+env(safe-area-inset-bottom))] left-5 text-sm leading-6 text-paper/80 text-shadow-[0_0_6px_var(--color-ink)] transition-opacity duration-1000 ease-room md:left-8',
          now && !now.alone ? 'opacity-100' : 'opacity-0',
        )}>
          <span className="block">두 지평선 사이 <span className="font-mono tabular-nums">{(now?.km ?? 0).toLocaleString('ko-KR')}</span>km</span>
          {!still && (
            <span className="block">
              {sent > 0 ? <>띄운 불빛 <span className="font-mono tabular-nums">{sent}</span></> : '도시를 꾹 눌러 불빛을 모으고, 저쪽 지구로 던져 보세요'}
            </span>
          )}
        </p>
        <p className={cx(
          'pointer-events-none absolute inset-x-6 top-[22%] text-center font-serif text-2xl leading-relaxed break-keep text-paper transition-opacity duration-[2500ms] ease-room md:text-4xl',
          now?.alone ? 'opacity-100' : 'opacity-0',
        )} aria-hidden={!now?.alone}>
          지평선은 하나만 남는다
          {sent > 0 && <span className="mt-3 block font-sans text-sm text-paper/80 md:text-base">띄운 불빛 {sent.toLocaleString('ko-KR')}개는 별이 되었다</span>}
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
