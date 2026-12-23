import { Ambience } from '../ambience';
import { turnToward, yawToward } from '../spring/walk';
import { openWalk, type Stage, type Visit } from '../walkthrough';
import { Hall } from './room';
import type { Show } from './shows';
import { EYE, HALL_W, SPEED, START, hallLength, keepInside, onFloor, placeOf, stepTo, tourGoal, workInView } from './walk';

export type { Visit };

/** 전시실을 그리는 것 — 지금 방(room.ts)과 새 그리기 시험(room-next.ts)이 같은 모양이다 */
export interface Room extends Stage {
  draw(time: number, dt: number, show?: boolean): void;
}

export interface Trial {
  stage(canvas: HTMLCanvasElement, small: boolean): Room;
}

/**
 * host 안에 긴 전시실을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onWork는 눈앞의 그림이 바뀔 때 불린다(가까운 그림이 없으면 −1).
 * trial을 주면 방을 그 방법으로 그린다(새 그리기 시험) — 시험 중에는 헤드셋으로 들어가지 않는다.
 */
export function openGallery(host: HTMLElement, onTour: (on: boolean) => void, onWork: (work: number) => void, show: Show, trial?: Trial): Visit {
  const sides = show.pieces.length - 1;
  let shown = -2;
  return openWalk(host, onTour, {
    label: show.label,
    debug: show.debug,
    start: { spot: START, time: 0, pitch: 0 },
    radius: hallLength(sides),
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small): Room => (trial ? trial.stage(canvas, small) : new Hall(canvas, small, show)),
    flat: !!trial,
    voice: () => new Ambience(show.chord, 3.4),
    keepInside: (x, z) => keepInside(x, z, sides),
    onFloor: (x, z) => onFloor(x, z, sides),
    stepTo: (from, to, max) => stepTo(from, to, max, sides),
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
      audio?.listen(at.x, at.z, at.yaw);
      room.draw(time, dt, showing);
    },
  });
}
