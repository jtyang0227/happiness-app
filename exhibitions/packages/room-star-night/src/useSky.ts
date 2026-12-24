import { useEffect, useRef, type RefObject } from 'react';
import { momentAt, starsInView, type Moment, type Seen, type View } from './night';
import { makeGlow, paint } from './paint';

/** 하늘 하나. 매 장면 바뀌는 값이라 React 상태가 아니라 ref에 둔다 */
export interface Sky { view: View; seen: Seen[]; counted: readonly number[]; labels: Map<number, HTMLElement> }

/** 벽에 이어 붙인 화면 count대 가운데 왼쪽부터 index번째(0부터) */
export interface WallSpot { index: number; count: number }

/** 벽에서는 화면 크기가 달라도 같은 그림이 되도록 이 크기에 맞춰 셈하고 통째로 늘린다 */
const DESIGN = { width: 480, height: 540 };

/**
 * canvas에 하늘을 그리고 낱말을 별 옆에 붙여 둔다.
 * 벽이면 벽 전체를 셈한 뒤 제 몫만 보이도록 옆으로 민다. 그래서 화면 사이의 별빛도, 낱말도 끊기지 않는다.
 */
export function useSky({ sky, still, wall, onFrame }: {
  sky: Sky; still: boolean; wall?: WallSpot; onFrame: (now: number, moment: Moment) => void;
}): { canvas: RefObject<HTMLCanvasElement | null>; redraw: () => void } {
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef(() => {});
  const latest = useRef(onFrame);
  useEffect(() => { latest.current = onFrame; });
  const index = wall?.index ?? 0;
  const count = wall?.count ?? 1;

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const color = getComputedStyle(el).color;
    const glow = makeGlow(color);
    let frame = 0;
    let dpr = 1;
    let offset = 0;
    let unit = 1;

    const place = (moment: Moment) => {
      const at = new Map(sky.seen.map((s) => [s.index, s]));
      sky.labels.forEach((label, star) => {
        const s = at.get(star);
        label.style.opacity = s ? String(moment.stars * Math.min(1, s.altitude / 6)) : '0';
        if (!s) return;
        // 화면 오른쪽 끝에서는 낱말을 별 왼쪽에 둔다
        const screen = sky.view.width / count;
        const flip = s.x % screen > screen - 90;
        label.style.transform = `translate(${s.x * unit - offset}px, ${s.y * unit}px) translate(${flip ? `calc(-100% - ${12 * unit}px)` : `${12 * unit}px`}, -50%)`;
      });
    };
    const paintNow = () => {
      const now = Date.now();
      const moment = momentAt(now, still);
      latest.current(now, moment);
      sky.seen = starsInView(moment.utcMs, sky.view);
      ctx.setTransform(dpr * unit, 0, 0, dpr * unit, -offset * dpr, 0);
      paint({ ctx, view: sky.view, moment, seen: sky.seen, counted: sky.counted, glow, color, t: still ? 0 : (now % 3_600_000) / 1000 });
      place(moment);
    };
    const watch = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
      offset = width * index;
      unit = sky.view.around ? Math.min(height / DESIGN.height, width / DESIGN.width) : 1;
      sky.view = { ...sky.view, width: (width * count) / unit, height: height / unit };
      paintNow();
    });
    watch.observe(el);

    draw.current = still ? paintNow : () => {};
    if (!still) {
      const step = () => { paintNow(); frame = requestAnimationFrame(step); };
      frame = requestAnimationFrame(step);
    }
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      draw.current = () => {};
    };
  }, [sky, still, index, count]);

  const redraw = useRef(() => draw.current());
  return { canvas, redraw: redraw.current };
}
