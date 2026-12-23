import { openWalk, type Visit } from '../walkthrough';
import { SLOT, dropAt, moodAt } from './cycle';
import { Room } from './room';
import { Sound } from './sound';
import { EYE, MAX_R, ROOM_R, SPEED, keepInside, stepTo, tourStep, turnToward, yawToward } from './walk';

export type { Visit };

const START = 8;

/** host 안에 "솟는 물" 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다. onTour는 자동 관람이 켜지고 꺼질 때 불린다 */
export function openSpringRoom(host: HTMLElement, onTour: (on: boolean) => void): Visit {
  let slot = Math.floor(START / SLOT);
  return openWalk(host, onTour, {
    label: '둥근 방 가운데에서 물이 솟고 빛줄기가 벽을 타고 오르는 3D 전시장',
    debug: 'springRoom',
    start: { spot: keepInside(0, 7.4), time: START, pitch: 0.06 },
    radius: ROOM_R,
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Room(canvas, small),
    voice: () => new Sound(),
    keepInside,
    stepTo,
    // 샘을 끼고 천천히 돌며, 빛이 오르면 올려다본다
    tour(at, time, dt) {
      const me = tourStep(at, time, dt);
      return {
        ...me,
        yaw: turnToward(at.yaw, yawToward(-me.x, -me.z) + 0.45 * Math.sin(time * 0.07), 0.22 * dt),
        pitch: at.pitch + (0.02 + 0.42 * Math.min(1, moodAt(time).rise) - at.pitch) * 0.25 * dt,
      };
    },
    frame(room, audio, at, time, dt, show) {
      const mood = moodAt(time);
      const now = Math.floor(time / SLOT);
      if (now !== slot) {
        slot = now;
        const d = dropAt(slot, mood.drops, MAX_R);
        if (d) {
          room.touch(d.x, d.z, 0.2, 0.13 * d.strength);
          audio?.drop(d.x, d.z, d.pitch, d.strength);
        }
      }
      audio?.follow(mood, at.x, at.z, at.yaw);
      room.draw(time, dt, mood, show);
    },
  });
}
