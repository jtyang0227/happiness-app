import { Ambience } from '../ambience';
import { turnToward, yawToward } from '../spring/walk';
import { openWalk, type Visit } from '../walkthrough';
import { Hall } from './room';
import type { Show } from './shows';
import { EYE, HALL_W, SPEED, START, hallLength, keepInside, SEEK_TIME, onFloor, placeOf, soughtAt, stepTo, tourGoal, workInView } from './walk';

export type { Visit };

/**
 * host 안에 긴 전시실을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onWork는 눈앞의 그림이 바뀔 때 불린다(가까운 그림이 없으면 −1).
 */
export function openGallery(host: HTMLElement, onTour: (on: boolean) => void, onWork: (work: number) => void, show: Show): Visit {
  const sides = show.pieces.length - 1;
  let shown = -2;
  // 그림 속에서 찾은 것 — 나갈 때까지 기억한다
  const found = new Set<number>();
  const hidden = show.pieces.filter((p) => p.seek).length;
  let gaze = -1;
  let stare = 0;
  let fresh = -1;
  let wave = -1;
  return openWalk(host, onTour, {
    label: show.label,
    debug: show.debug,
    start: { spot: START, time: 0, pitch: 0 },
    radius: hallLength(sides),
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Hall(canvas, small, show, matchMedia('(prefers-reduced-motion: reduce)').matches),
    voice: () => new Ambience(show.chord, 3.4),
    keepInside: (x, z) => keepInside(x, z, sides),
    onFloor: (x, z) => onFloor(x, z, sides),
    stepTo: (from, to, max) => stepTo(from, to, max, sides),
    sense: hidden ? (me, dt) => {
      const now = me.touring ? -1 : soughtAt(me, show.pieces);
      stare = now === gaze ? stare + dt : 0;
      gaze = now;
      if (now < 0 || stare < SEEK_TIME || found.has(now)) return;
      found.add(now);
      fresh = now;
      if (found.size === hidden) wave = 1.8;
    } : undefined,
    // 그림 앞에 차례로 서서 바라본다
    tour(at, time, dt) {
      const goal = tourGoal(time, sides);
      const me = stepTo(at, goal.spot, 1.25 * dt, sides);
      return {
        ...me,
        yaw: turnToward(at.yaw, yawToward(goal.look.x - me.x, goal.look.z - me.z), 0.85 * dt),
        pitch: at.pitch + (goal.pitch - at.pitch) * Math.min(1, 1.2 * dt),
      };
    },
    frame(room, audio, at, time, dt, showing) {
      const now = workInView(at.x, at.z, at.yaw, sides);
      if (now !== shown) {
        shown = now;
        onWork(now);
        if (now >= 0) {
          const p = placeOf(now, sides);
          audio?.ping(p.x * (1 - 0.1 / HALL_W), 1.8, p.z, show.chord[2] * (now ? 2 : 1.5), 0.05, 2.6);
        }
      }
      if (fresh >= 0) {
        room.light(fresh);
        const p = placeOf(fresh, sides);
        [2, 3].forEach((n) => audio?.ping(p.x, 1.8, p.z, show.chord[n] * 4, 0.06, 3.4));
        fresh = -1;
      }
      // 마지막 음이 울린 뒤에 물결이 온다
      if (wave > 0) {
        wave -= dt;
        if (wave <= 0) {
          room.wave();
          audio?.surf(9);
        }
      }
      audio?.listen(at.x, at.z, at.yaw);
      room.draw(time, dt, showing);
    },
  });
}
