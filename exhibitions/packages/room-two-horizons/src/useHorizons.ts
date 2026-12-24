import { useEffect, useRef, useState, type RefObject } from 'react';
import { utcToKst } from '@exhibit/sky';
import { Flock } from './flock';
import { createPainter, type Painter } from './paint';
import { LOOP_S, distanceKm, sceneAt, sunriseAzimuth, viewOf } from './scene';

/** 화면 글자가 읽는 값 */
export interface Reading {
  km: number;
  /** 지평선이 하나만 남았는지 */
  alone: boolean;
  /** 이번 바퀴에 띄운 불빛 */
  sent: number;
}

/** 손끝이 하는 일. 자리는 화면 좌표(세로 -1~1, 위가 1) */
export interface Fingers {
  down: (id: number, x: number, y: number) => void;
  move: (id: number, x: number, y: number) => void;
  up: (id: number) => void;
  leave: () => void;
  /** 손을 대지 않고 불빛 몇 개를 띄운다 */
  send: () => void;
}

export type PaintState = 'loading' | 'ready' | 'unsupported';

/** 한 장 그리는 데 걸린 시간이 이보다 길면 해상도를 낮춘다 */
const SLOW_MS = 24;
/** 아무도 손대지 않으면 이만큼마다 불빛 하나가 저절로 건너간다 */
const ALONE_MS = 6500;

const round = (km: number) => (km >= 1000 ? Math.round(km / 10) * 10 : Math.max(1, Math.round(km)));

/** 두 지구를 canvas에 그린다. stillAt이 있으면 그 때의 장면을 한 번만 그린다 */
export function useHorizons({ assets, stillAt, onRead }: {
  assets: string; stillAt: number | null; onRead: (reading: Reading) => void;
}): { canvas: RefObject<HTMLCanvasElement | null>; state: PaintState; fingers: Fingers } {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [painter, setPainter] = useState<Painter | null>(null);
  const [failed, setFailed] = useState(false);
  const [flock] = useState(() => new Flock());
  const touch = useRef({ x: 0, y: 0, strength: 0, over: false, moved: 0, asked: 0, side: -1 as -1 | 1 });

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let gone = false;
    let made: Painter | null = null;
    const lost = (e: Event) => { e.preventDefault(); setFailed(true); };
    el.addEventListener('webglcontextlost', lost);
    createPainter(el, assets).then(
      (p) => { if (gone) p.dispose(); else { made = p; setPainter(p); } },
      () => { if (!gone) setFailed(true); },
    );
    return () => {
      gone = true;
      el.removeEventListener('webglcontextlost', lost);
      made?.dispose();
    };
  }, [assets]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !painter || failed) return;
    const heading = sunriseAzimuth(utcToKst(Date.now()).dateKey);
    const clock = () => (Date.now() / 1000) % LOOP_S;
    const look = (seconds: number) => viewOf(sceneAt(seconds), heading, el.width / el.height);
    let frame = 0;
    let scale = 1;
    let skip = false;
    let halved = false;
    let last = performance.now();
    let slow = 0;
    let lastAlone = last;

    const show = (seconds: number, live: boolean) => {
      const view = look(seconds);
      painter.paint(view, live ? { waves: flock.waves, touch: touch.current, points: flock.points, count: flock.write(view, seconds) } : undefined);
      onRead({ km: round(distanceKm(view.scene)), alone: view.scene.dawn > 0.7 && view.scene.shade > 0.5, sent: flock.count });
    };
    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1) * scale;
      el.width = Math.max(1, Math.round(width * dpr));
      el.height = Math.max(1, Math.round(height * dpr));
      show(stillAt ?? clock(), stillAt === null);
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);

    if (stillAt === null) {
      const step = (now: number) => {
        frame = requestAnimationFrame(step);
        if (halved && (skip = !skip)) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        // 느린 기기: 해상도를 두 번까지 낮추고, 그래도 느리면 한 장씩 건너뛴다
        slow = document.hidden ? 0 : slow * 0.95 + (now - last > SLOW_MS * (halved ? 2 : 1) ? 0.05 : 0);
        last = now;
        if (slow > 0.7 && !halved) {
          slow = 0;
          if (scale > 0.5) { scale *= 0.7; fit(); } else halved = true;
        }
        const seconds = clock();
        const view = look(seconds);
        if (view.scene.shade === 0) flock.reset();
        const t = touch.current;
        if (t.asked > 0) {
          t.asked -= 1;
          flock.launch(view, 6, t.side, true);
          // 다음에는 반대쪽에서 띄운다. 위쪽이 하늘이면 아래에서만
          t.side = view.scene.dawn > 0.2 ? -1 : (-t.side as -1 | 1);
        }
        const waiting = flock.hands.size === 0 && now - t.moved > 4000 && view.scene.lights > 0.4 && view.scene.shade === 1;
        if (waiting && now - lastAlone > ALONE_MS) {
          lastAlone = now;
          flock.launch(view, 1, Math.random() < 0.5 ? -1 : 1, false);
        }
        flock.step(dt, view);
        t.strength += ((t.over || flock.hands.size > 0 ? 1 : 0) - t.strength) * (1 - Math.exp(-dt * 6));
        show(seconds, true);
      };
      frame = requestAnimationFrame(step);
    }
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [painter, failed, stillAt, onRead, flock]);

  const [fingers] = useState<Fingers>(() => {
    const seen = new Map<number, number>();
    const at = (x: number, y: number) => Object.assign(touch.current, { x, y, over: true, moved: performance.now() });
    return {
      down(id, x, y) { at(x, y); seen.set(id, performance.now()); flock.press(id, x, y); },
      move(id, x, y) {
        at(x, y);
        const now = performance.now();
        const before = seen.get(id);
        if (before === undefined) return;
        flock.move(id, x, y, Math.max(0.004, (now - before) / 1000));
        seen.set(id, now);
      },
      up(id) { seen.delete(id); flock.release(id); touch.current.moved = performance.now(); },
      leave() { touch.current.over = false; },
      send() { touch.current.asked += 1; touch.current.moved = performance.now(); },
    };
  });
  return { canvas, state: failed ? 'unsupported' : painter ? 'ready' : 'loading', fingers };
}
