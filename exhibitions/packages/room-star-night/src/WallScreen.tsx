'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cx, useReducedMotion } from '@exhibit/ui';
import { CLOSING, COUNT_MS, clockText, tallyAt, wordOf, type Moment, type Tally } from './night';
import { useSky, type Sky, type WallSpot } from './useSky';

/** 1em = 가로 480, 세로 540에 맞춰 셈한 화면의 16px(useSky의 DESIGN) */
const EM = 'text-[min(calc(16*100cqh/540),calc(16*100cqw/480))]';

/**
 * 화면 여러 대에 걸쳐 두른 하늘 가운데 한 대 몫. 만지는 단추 없이 저절로 센다.
 * 놓인 자리를 꽉 채우고, 별과 글자는 화면 크기에 맞춰 함께 커진다.
 */
export function WallScreen({ index, count }: WallSpot) {
  const [sky] = useState<Sky>(() => ({ view: { width: 0, height: 0, look: 140, around: true }, seen: [], counted: [], labels: new Map() }));
  const still = useReducedMotion();
  const tally = useRef<{ size: string; value: Tally } | null>(null);
  const [counted, setCounted] = useState<readonly number[]>([]);
  const [hud, setHud] = useState<{ time: string; morning: boolean } | null>(null);

  const onFrame = useCallback((now: number, moment: Moment) => {
    const { width, height } = sky.view;
    const size = `${Math.round(width)}x${Math.round(height)}`;
    const before = tally.current?.size === size ? tally.current.value : undefined;
    // 움직임 줄이기에서는 낱말 여섯 개가 놓인 때에 멈춘다
    const value = tallyAt(still ? COUNT_MS * 6 : now, sky.view, width / count, before);
    tally.current = { size, value };
    if (sky.counted !== value.stars) {
      sky.counted = value.stars;
      setCounted(value.stars);
    }
    const next = { time: clockText(moment.minutes), morning: moment.closing > 0.5 };
    setHud((prev) => (prev && prev.time === next.time && prev.morning === next.morning ? prev : next));
  }, [sky, still, count]);

  const { canvas, redraw } = useSky({ sky, still, wall: { index, count }, onFrame });
  useEffect(redraw, [counted, redraw]);

  return (
    <div className="relative size-full overflow-hidden bg-ink text-paper select-none [container-type:size]">
      <div className={cx('absolute inset-0', EM)}>
        <canvas ref={canvas} role="img" aria-label={`1941년 11월 5일 밤 서울의 별하늘, 화면 ${count}대 가운데 왼쪽에서 ${index + 1}번째`} className="block size-full text-star" />

        {counted.map((star, i) => (
          <span
            key={star}
            ref={(el) => { if (el) sky.labels.set(star, el); else sky.labels.delete(star); }}
            className="pointer-events-none absolute top-0 left-0 font-serif whitespace-nowrap opacity-0 text-shadow-[0_0_0.5em_var(--color-ink)]"
          >
            {wordOf(i + 1)}
          </span>
        ))}

        {index === 0 && hud && (
          <p className="absolute bottom-[2em] left-[2em] text-[0.75em] whitespace-nowrap text-paper/80">
            1941년 11월 {hud.time.startsWith('밤') ? '5일' : '6일'} {hud.time}
          </p>
        )}

        {/* 글이 화면 사이에 걸리지 않도록 가운데 한 대에만 둔다 */}
        {index === Math.floor(count / 2) && (
          <p aria-hidden={!hud?.morning} className={cx(
            'absolute inset-x-[1em] top-[34%] text-center font-serif text-[1.6em] leading-relaxed break-keep text-shadow-[0_0_1em_var(--color-ink)]',
            // 처음부터 걸어 두면 스타일이 오기 전에 보이던 글이 천천히 사라진다
            hud && 'transition-opacity duration-[2500ms] ease-room',
            hud?.morning ? 'opacity-100' : 'opacity-0',
          )}>
            {CLOSING.map((line) => <span key={line} className="block">{line}</span>)}
          </p>
        )}
      </div>
    </div>
  );
}
