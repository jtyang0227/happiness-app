import { dropAt } from '../spring/cycle';
import { turnToward, yawToward } from '../spring/walk';
import { openWalk, type Visit } from '../walkthrough';
import { lightAt, workAt } from './cycle';
import { Room } from './room';
import { Sound } from './sound';
import { EYE, MAX_R, ROOM_R, SPEED, angleAt, keepInside, stepTo, tourSpot } from './walk';

export type { Visit };

/** 들어설 때 정면의 '수련'에 빛이 닿아 있다 */
const START = 13;
/** 물방울이 떨어질 수 있는 간격(초) */
const BEAT = 1.1;

/**
 * host 안에 "모네의 하루" 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onWork는 빛이 다른 그림으로 옮겨 갈 때 불린다(밤에는 −1).
 */
export function openMonetRoom(host: HTMLElement, onTour: (on: boolean) => void, onWork: (work: number) => void): Visit {
  let beat = Math.floor(START / BEAT);
  let shown = -2;
  return openWalk(host, onTour, {
    label: '둥근 방의 벽을 모네의 그림 여섯 점이 둘러싸고, 빛이 새벽부터 해질녘까지 그림을 차례로 비추는 3D 전시장',
    debug: 'monetRoom',
    start: { spot: { x: 0, z: 2.6 }, time: START, pitch: 0.04 },
    radius: ROOM_R,
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Room(canvas, small),
    voice: () => new Sound(),
    keepInside,
    stepTo,
    // 빛을 따라 돌아서며, 밤에는 연못을 내려다본다
    tour(at, time, dt) {
      const light = lightAt(time);
      const me = stepTo(at, tourSpot(light.sun), 0.42 * dt);
      const a = angleAt(light.sun);
      return {
        ...me,
        yaw: turnToward(at.yaw, yawToward(Math.cos(a) * ROOM_R - me.x, Math.sin(a) * ROOM_R - me.z), 0.3 * dt),
        pitch: at.pitch + (0.05 - 0.3 * (1 - light.day) - at.pitch) * 0.3 * dt,
      };
    },
    frame(room, audio, at, time, dt, show) {
      const light = lightAt(time);
      const work = workAt(light.sun);
      const now = light.day < 0.35 ? -1 : work;
      if (now !== shown) {
        shown = now;
        onWork(now);
        const a = angleAt(work);
        if (now >= 0) audio?.bell(Math.cos(a) * ROOM_R, Math.sin(a) * ROOM_R, work);
      }
      const b = Math.floor(time / BEAT);
      if (b !== beat) {
        beat = b;
        const d = dropAt(beat, 0.3 + 0.35 * (1 - light.day), MAX_R);
        if (d) {
          room.touch(d.x, d.z, 0.2, 0.1 * d.strength);
          audio?.drop(d.x, d.z, d.pitch, d.strength);
        }
      }
      audio?.follow(light, work, at.x, at.z, at.yaw);
      room.draw(time, dt, light, show);
    },
  });
}
