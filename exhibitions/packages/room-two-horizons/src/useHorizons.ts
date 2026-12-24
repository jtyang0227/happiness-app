import { useEffect, useRef, useState, type RefObject } from 'react';
import { utcToKst } from '@exhibit/sky';
import { LOOP_S, moveHand, distanceKm, sceneAt, sunriseAzimuth } from './scene';
import { createPainter, type Painter } from './paint';

/** 화면 글자가 읽는 값 */
export interface Reading { km: number; /** 지평선이 하나만 남았는지 */ alone: boolean }

/** 손으로 벌리고 모으기. 옮긴 만큼은 초로 잰다 */
export interface Reach { by: (seconds: number) => void; hold: (on: boolean) => void }

export type PaintState = 'loading' | 'ready' | 'unsupported';

/** 손을 뗀 뒤 이만큼 있다가 시계의 자리로 돌아간다 */
const REST_MS = 2500;
/** 한 장 그리는 데 걸린 시간이 이보다 길면 해상도를 낮춘다 */
const SLOW_MS = 24;

const round = (km: number) => (km >= 1000 ? Math.round(km / 10) * 10 : Math.max(1, Math.round(km)));

/** 두 지구를 canvas에 그린다. stillAt이 있으면 그 때의 장면을 한 번만 그린다 */
export function useHorizons({ assets, stillAt, onRead }: {
  assets: string; stillAt: number | null; onRead: (reading: Reading) => void;
}): { canvas: RefObject<HTMLCanvasElement | null>; state: PaintState; reach: Reach } {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [painter, setPainter] = useState<Painter | null>(null);
  const [failed, setFailed] = useState(false);
  const hand = useRef({ goal: 0, offset: 0, held: false, touched: 0 });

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
    let frame = 0;
    let scale = 1;
    let skip = false;
    let halved = false;
    let last = performance.now();
    let slow = 0;

    const show = (seconds: number) => {
      const scene = sceneAt(seconds);
      painter.paint(scene, heading);
      onRead({ km: round(distanceKm(scene)), alone: scene.dawn > 0.7 && scene.shade > 0.5 });
    };
    const clock = () => (Date.now() / 1000) % LOOP_S;
    const paintNow = () => show(stillAt ?? clock() + hand.current.offset);
    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1) * scale;
      el.width = Math.max(1, Math.round(width * dpr));
      el.height = Math.max(1, Math.round(height * dpr));
      paintNow();
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);

    if (stillAt === null) {
      const step = (now: number) => {
        frame = requestAnimationFrame(step);
        if (halved && (skip = !skip)) return;
        const dt = Math.min(0.1, (now - last) / 1000);
        // 느린 기기: 해상도를 두 번까지 낮추고, 그래도 느리면 한 장씩 건너뛴다
        slow = document.hidden ? 0 : slow * 0.95 + (now - last > SLOW_MS * (halved ? 2 : 1) ? 0.05 : 0);
        last = now;
        if (slow > 0.7 && !halved) {
          slow = 0;
          if (scale > 0.5) { scale *= 0.7; fit(); } else halved = true;
        }
        const h = hand.current;
        const seconds = clock();
        if (!h.held && now - h.touched > REST_MS) h.goal *= Math.exp(-dt / 4);
        h.offset += (h.goal - h.offset) * (1 - Math.exp(-dt * 5));
        show(seconds + h.offset);
      };
      frame = requestAnimationFrame(step);
    }
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [painter, failed, stillAt, onRead]);

  const [reach] = useState<Reach>(() => ({
    by(seconds) {
      const h = hand.current;
      h.goal = moveHand((Date.now() / 1000) % LOOP_S, h.goal, seconds);
      h.touched = performance.now();
    },
    hold(on) {
      hand.current.held = on;
      hand.current.touched = performance.now();
    },
  }));
  return { canvas, state: failed ? 'unsupported' : painter ? 'ready' : 'loading', reach };
}
