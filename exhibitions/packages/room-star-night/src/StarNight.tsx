'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { compass } from '@exhibit/sky';
import { Placard, RoomFrame, TextButton, cx, useReducedMotion, type PlacardText } from '@exhibit/ui';
import { CLOSING, clockText, momentAt, nextStar, pickStar, starsInView, wordOf, type Moment, type Seen, type View } from './night';
import { makeGlow, paint } from './paint';

const PLACARD: PlacardText = {
  title: '별 헤는 밤',
  year: '2026 (시: 윤동주, 1941)',
  medium: '별 1,630개의 자리, 달과 행성, 글자. 3분',
  body: [
    '윤동주가 「별 헤는 밤」을 쓴 1941년 11월 5일, 서울의 하늘이다. 별과 달과 행성이 그날 있던 자리에 떠 있고, 밤 아홉 시부터 아침까지가 3분에 지나간다.',
    '별을 누르면 시에서 별마다 붙던 말이 하나씩 놓인다. 아침이 오면 헤던 별은 사라지고 다음 밤이 시작된다.',
    '그날은 보름 이튿날 무렵이라 달이 밝았다. 실제로는 이보다 별이 적게 보였을 것이다.',
  ],
};

const AUTO_MS = 5000;
const TURN = 30;

export function StarNight({ exit }: { exit: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef(new Map<number, HTMLElement>());
  // 매 장면 바뀌는 값은 React 밖에 둔다. 화면 글자(시각·센 별)만 상태로 올린다
  const view = useRef<View>({ width: 0, height: 0, look: 140 });
  const seen = useRef<Seen[]>([]);
  const countedRef = useRef<number[]>([]);
  const redraw = useRef(() => {});

  const [counted, setCounted] = useState<number[]>([]);
  const [hud, setHud] = useState<{ time: string; look: string; morning: boolean } | null>(null);
  const [auto, setAuto] = useState(false);
  const [about, setAbout] = useState(false);
  const reduced = useReducedMotion();

  const change = useCallback((next: number[]) => {
    countedRef.current = next;
    setCounted(next);
  }, []);
  const count = useCallback((index: number | null) => {
    if (index !== null) change([...countedRef.current, index]);
  }, [change]);
  const countNext = useCallback(() => {
    count(nextStar(seen.current, view.current, new Set(countedRef.current)));
  }, [count]);
  const turn = useCallback((degrees: number) => {
    view.current.look = (view.current.look + degrees + 360) % 360;
    redraw.current();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const color = getComputedStyle(el).color;
    const glow = makeGlow(color);
    let frame = 0;
    let night = -1;

    const place = (moment: Moment) => {
      const at = new Map(seen.current.map((s) => [s.index, s]));
      labels.current.forEach((label, index) => {
        const s = at.get(index);
        label.style.opacity = s ? String(moment.stars * Math.min(1, s.altitude / 6)) : '0';
        if (!s) return;
        // 오른쪽 끝에서는 낱말을 별 왼쪽에 둔다
        const flip = s.x > view.current.width - 90;
        label.style.transform = `translate(${s.x}px, ${s.y}px) translate(${flip ? 'calc(-100% - 12px)' : '12px'}, -50%)`;
      });
    };

    const draw = () => {
      const now = Date.now();
      const moment = momentAt(now, reduced);
      if (moment.night !== night) {
        if (night !== -1) change([]);
        night = moment.night;
      }
      seen.current = starsInView(moment.utcMs, view.current);
      paint({ ctx, view: view.current, moment, seen: seen.current, counted: countedRef.current, glow, color, t: reduced ? 0 : (now % 3_600_000) / 1000 });
      place(moment);
      const next = { time: clockText(moment.minutes), look: compass(view.current.look), morning: moment.closing > 0.5 };
      setHud((prev) => (prev && prev.time === next.time && prev.look === next.look && prev.morning === next.morning ? prev : next));
    };

    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      view.current.width = width;
      view.current.height = height;
      draw();
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);

    if (reduced) {
      redraw.current = draw;
    } else {
      const step = () => { draw(); frame = requestAnimationFrame(step); };
      frame = requestAnimationFrame(step);
    }
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      redraw.current = () => {};
    };
  }, [reduced, change]);

  // 센 별이 바뀌면 멈춰 있는 화면도 한 번 다시 그린다
  useEffect(() => { redraw.current(); }, [counted]);

  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(countNext, AUTO_MS);
    return () => window.clearInterval(id);
  }, [auto, countNext]);

  const drag = useRef<{ x: number; look: number; moved: boolean } | null>(null);
  const onDown = (e: ReactPointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, look: view.current.look, moved: false };
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 6) d.moved = true;
    if (!d.moved) return;
    view.current.look = (d.look - (dx / view.current.width) * 90 + 720) % 360;
    redraw.current();
  };
  const onUp = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const box = e.currentTarget.getBoundingClientRect();
    count(pickStar(seen.current, e.clientX - box.left, e.clientY - box.top, new Set(countedRef.current)));
  };

  const last = counted.length;
  return (
    <RoomFrame
      overlay
      header={<>{exit}<TextButton aria-expanded={about} onClick={() => setAbout(!about)}>{about ? '설명 닫기' : '작품 설명'}</TextButton></>}
      controls={
        <>
          <TextButton onClick={countNext} disabled={hud?.morning}>별 하나 헤기</TextButton>
          <TextButton pressed={auto} onClick={() => setAuto(!auto)}>저절로 헤기</TextButton>
          <span className="ml-auto flex items-center">
            <TextButton aria-label="왼쪽으로 돌아보기" onClick={() => turn(-TURN)}>←</TextButton>
            <span className="min-w-14 text-center text-sm text-paper/75">{hud?.look}</span>
            <TextButton aria-label="오른쪽으로 돌아보기" onClick={() => turn(TURN)}>→</TextButton>
          </span>
        </>
      }
    >
      <div className="absolute inset-0 overflow-hidden select-none">
        <canvas
          ref={canvas}
          role="img"
          aria-label="1941년 11월 5일 밤 서울의 별하늘. 아래 단추로 별을 헤거나 돌아볼 수 있다."
          className="block size-full cursor-crosshair touch-none text-star"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => { drag.current = null; }}
        />

        {counted.map((index, i) => (
          <span
            key={index}
            ref={(el) => { if (el) labels.current.set(index, el); else labels.current.delete(index); }}
            className="pointer-events-none absolute top-0 left-0 font-serif text-lg whitespace-nowrap text-paper opacity-0 text-shadow-[0_0_8px_var(--color-ink)] md:text-xl"
          >
            {wordOf(i + 1)}
          </span>
        ))}

        <p className="pointer-events-none absolute bottom-[calc(3.25rem+env(safe-area-inset-bottom))] left-5 text-sm leading-6 text-paper/80 md:left-8">
          <span className="block">1941년 11월 {hud?.time.startsWith('밤') === false ? '6일' : '5일'} {hud?.time}</span>
          {last > 0 ? <span className="block">헤아린 별 <span className="font-mono tabular-nums">{last}</span></span> : <span className="block">{hud?.morning ? '' : '별을 눌러 하나씩 헤어 보세요'}</span>}
        </p>

        <p className={cx(
          'pointer-events-none absolute inset-x-6 top-[34%] text-center font-serif text-2xl leading-relaxed break-keep text-paper transition-opacity duration-[2500ms] ease-room text-shadow-[0_0_20px_var(--color-ink)] md:text-4xl md:leading-relaxed',
          hud?.morning ? 'opacity-100' : 'opacity-0',
        )} aria-hidden={!hud?.morning}>
          {CLOSING.map((line) => <span key={line} className="block">{line}</span>)}
        </p>

        <p className="sr-only" aria-live="polite">{last > 0 ? `별 하나에 ${wordOf(last)}. 헤아린 별 ${last}` : ''}</p>
      </div>
      {about && (
        <div className="absolute inset-0 overflow-y-auto bg-ink/90 px-5 py-16 md:px-8 md:py-20">
          <Placard text={PLACARD} />
        </div>
      )}
    </RoomFrame>
  );
}
