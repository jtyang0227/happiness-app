import { useEffect, useRef, useState, type RefObject } from 'react';
import { DAY_MS, daylightAt, leadingTone, sandAt, strokeBetween, sweepAcross, zoomFor, type Spot, type Stroke } from './dune';
import { Sand } from './sand';
import { Voice } from './voice';

export type SandState = 'loading' | 'ready' | 'unsupported';

export interface Hands {
  down: (id: number, x: number, y: number) => void;
  move: (id: number, x: number, y: number) => void;
  up: (id: number) => void;
  /** 손을 대지 않고 비탈 한 곳을 쓴다 */
  sweep: () => void;
}

const SLOW_MS = 26;
/** 한 장마다 모래가 흐르는 걸음 수 */
const STEPS = 7;
/** 아무도 손대지 않으면 이만큼마다 한 곳이 저절로 무너진다 */
const ALONE_MS = 11_000;
/** 움직임 줄이기에서 빛이 멈춰 있는 때 */
const STILL_AT = DAY_MS * 0.44;

interface Touching { from: Spot | null; waiting: Stroke[] }

/** 모래언덕을 canvas에 그리고 손짓과 소리를 잇는다. onTone은 가장 크게 우는 음이 바뀔 때 불린다 */
export function useSand({ calm, loud, onTone }: { calm: boolean; loud: boolean; onTone: (hz: number | null) => void }): {
  canvas: RefObject<HTMLCanvasElement | null>; state: SandState; hands: Hands;
} {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sand, setSand] = useState<Sand | null>(null);
  const [failed, setFailed] = useState(false);
  const touching = useRef(new Map<number, Touching>());
  const queue = useRef<Stroke[]>([]);
  const touched = useRef(0);
  const voice = useRef<Voice | null>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let made: Sand | null = null;
    const lost = (e: Event) => { e.preventDefault(); setFailed(true); };
    el.addEventListener('webglcontextlost', lost);
    // 셰이더 준비가 첫 화면을 막지 않도록 한 박자 미룬다
    const id = window.setTimeout(() => {
      try { made = new Sand(el); setSand(made); } catch { setFailed(true); }
    });
    return () => {
      window.clearTimeout(id);
      el.removeEventListener('webglcontextlost', lost);
      made?.dispose();
    };
  }, []);

  useEffect(() => {
    if (loud) (voice.current ??= new Voice()).resume();
    else voice.current?.pause();
  }, [loud]);
  useEffect(() => () => { voice.current?.close(); voice.current = null; }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !sand || failed) return;
    let frame = 0, count = 0, slow = 0;
    let scale = 0.75;
    let last = performance.now();
    let lastAlone = last;
    // 움직임 줄이기에서는 모래가 흐르는 동안에만 다시 그린다
    let busy = 2;

    const paint = (now: number) => sand.paint(daylightAt(calm ? STILL_AT : Date.now()), zoomFor(el.width / el.height), calm ? 0 : (now / 1000) % 3600);
    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      const dpr = Math.min(1.5, window.devicePixelRatio || 1) * scale;
      el.width = Math.max(1, Math.round(width * dpr));
      el.height = Math.max(1, Math.round(height * dpr));
      paint(performance.now());
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const gap = now - last;
      last = now;
      slow = document.hidden ? 0 : slow * 0.95 + (gap > SLOW_MS ? 0.05 : 0);
      if (slow > 0.7 && scale > 0.32) { slow = 0; scale *= 0.75; fit(); }

      const strokes: Stroke[] = [];
      for (const t of touching.current.values()) strokes.push(...t.waiting.splice(0, 3));
      const next = queue.current.shift();
      if (next) strokes.push(next);
      if (!calm && now - touched.current > ALONE_MS && now - lastAlone > ALONE_MS) {
        lastAlone = now;
        queue.current.push(...sweepAcross(Math.random(), 7));
      }
      if (strokes.length > 0) busy = 120;
      if (calm && busy <= 0) return;
      sand.flow(STEPS, strokes);
      if (count++ % 3 === 0) {
        const flows = sand.measure();
        voice.current?.sing(flows);
        const hz = leadingTone(flows);
        onTone(hz);
        busy = hz === null ? busy - 1 : Math.max(busy, 60);
      }
      paint(now);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [sand, failed, calm, onTone]);

  const [hands] = useState<Hands>(() => {
    const spot = (x: number, y: number) => {
      const el = canvas.current!;
      return sandAt(x, y, el.clientWidth / el.clientHeight);
    };
    return {
      down(id, x, y) { touching.current.set(id, { from: spot(x, y), waiting: [] }); touched.current = performance.now(); },
      move(id, x, y) {
        const t = touching.current.get(id);
        if (!t) return;
        touched.current = performance.now();
        const to = spot(x, y);
        if (t.from && to) {
          const strokes = strokeBetween(t.from, to);
          // 아주 조금 움직였으면 다음 움직임과 합친다
          if (strokes.length === 0 && Math.hypot(to.x - t.from.x, to.z - t.from.z) < 0.02) return;
          t.waiting.push(...strokes);
        }
        t.from = to;
      },
      up(id) {
        const t = touching.current.get(id);
        if (t) queue.current.push(...t.waiting);
        touching.current.delete(id);
      },
      sweep() { queue.current.push(...sweepAcross(Math.random())); touched.current = performance.now(); },
    };
  });
  return { canvas, state: failed ? 'unsupported' : sand ? 'ready' : 'loading', hands };
}
