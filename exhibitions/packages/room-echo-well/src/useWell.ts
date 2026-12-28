import { useEffect, useRef, useState, type RefObject } from 'react';
import { Answer } from './answer';
import { SOUNDS } from './shader';
import { View } from './view';
import { Voice } from './voice';
import { answerAt, clapAt, dropAt, knockAt, scratchAt, stepAt, walkerAt, type Sound } from './well';

export type WellState = 'loading' | 'ready' | 'unsupported';

export interface Hands {
  knock: (x: number, y: number) => void;
  scratch: (x: number, y: number) => void;
  clap: () => void;
}

const SLOW_MS = 26;
/** 앞쪽 자리는 발소리가 돌아가며 쓴다. 나머지는 손과 물방울과 답이 쓴다 */
const FEET = 4;
const STEP_SECONDS = 0.72;
const SCRATCH_SECONDS = 0.16;
const seconds = () => performance.now() / 1000;

/** 우물을 canvas에 그리고 손짓과 소리를 잇는다. onAnswer는 계단의 사람이 답하기 시작할 때 두드릴 횟수로 불린다 */
export function useWell({ calm, loud, onAnswer }: { calm: boolean; loud: boolean; onAnswer: (count: number) => void }): {
  canvas: RefObject<HTMLCanvasElement | null>; state: WellState; hands: Hands;
} {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);
  const sounds = useRef<(Sound | null)[]>(Array.from({ length: SOUNDS }, () => null));
  const voice = useRef<Voice | null>(null);
  const [answer] = useState(() => new Answer());

  const [emit] = useState(() => (sound: Sound) => {
    const all = sounds.current;
    let slot = FEET;
    // 빈 자리가 없으면 가장 먼저 사라질 소리를 지운다
    for (let i = FEET; i < SOUNDS; i++) {
      const end = (s: Sound | null | undefined) => (s ? s.born + s.life : 0);
      if (end(all[i]) < end(all[slot])) slot = i;
    }
    all[slot] = sound;
  });

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let made: View | null = null;
    const lost = (e: Event) => { e.preventDefault(); setFailed(true); };
    el.addEventListener('webglcontextlost', lost);
    // 셰이더 준비가 첫 화면을 막지 않도록 한 박자 미룬다
    const id = window.setTimeout(() => {
      try { made = new View(el); setView(made); } catch { setFailed(true); }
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
    if (!el || !view || failed) return;
    let frame = 0, slow = 0, scale = 1;
    let last = seconds();
    let walked = 0, steps = 0, nextStep = last + 0.4, nextDrop = last + 0.8;
    // 움직임 줄이기에서는 소리가 남아 있는 동안에만 다시 그린다
    let settled = false;

    const paint = (now: number) => view.paint(sounds.current, walkerAt(walked), walked / STEP_SECONDS, now, calm);
    const fit = () => {
      const { width, height } = el.getBoundingClientRect();
      const dpr = Math.min(1.5, window.devicePixelRatio || 1) * scale;
      view.resize(Math.max(1, Math.round(width * dpr)), Math.max(1, Math.round(height * dpr)));
      paint(seconds());
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);

    const tick = () => {
      frame = requestAnimationFrame(tick);
      const now = seconds();
      const gap = now - last;
      last = now;
      slow = slow * 0.95 + (gap * 1000 > SLOW_MS ? 0.05 : 0);
      if (slow > 0.7 && scale > 0.4) { slow = 0; scale *= 0.75; fit(); }

      const count = answer.begin(now);
      if (count !== null) onAnswer(count);
      if (answer.strikes(now)) {
        const reply = answerAt(walkerAt(walked), now);
        emit(reply);
        voice.current?.answer(reply.place);
      }
      if (!calm && !answer.standing(now)) {
        walked += Math.min(gap, 0.1);
        if (now >= nextStep) {
          const step = stepAt(walkerAt(walked), now);
          sounds.current[steps++ % FEET] = step;
          voice.current?.step(step.place);
          nextStep = now + STEP_SECONDS;
        }
      }
      if (now >= nextDrop) {
        const drop = dropAt(now);
        emit(drop);
        voice.current?.drop(drop.place);
        // 움직임 줄이기에서는 처음 한 번만 떨어져 우물이 어디 있는지 알려 준다
        nextDrop = calm ? Infinity : now + 11 + 3 * Math.sin(now);
      }
      const alive = sounds.current.some((s) => s && now < s.born + s.life);
      if (calm && !alive && settled) return;
      settled = !alive;
      paint(now);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [view, failed, calm, answer, emit, onAnswer]);

  const lastScratch = useRef(0);
  const hands: Hands = {
    knock(x, y) {
      const place = view?.touch(x, y);
      if (!place) return;
      const now = seconds();
      emit(knockAt(place, now));
      answer.hear(now);
      voice.current?.knock(place);
      lastScratch.current = now;
    },
    scratch(x, y) {
      const now = seconds();
      if (now - lastScratch.current < SCRATCH_SECONDS) return;
      const place = view?.touch(x, y);
      if (!place) return;
      lastScratch.current = now;
      emit(scratchAt(place, now));
      voice.current?.scratch(place);
    },
    clap() {
      const clap = clapAt(seconds());
      emit(clap);
      answer.hear(clap.born);
      voice.current?.clap(clap.place);
    },
  };
  return { canvas, state: failed ? 'unsupported' : view ? 'ready' : 'loading', hands };
}
