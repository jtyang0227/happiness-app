import { dropAt } from '../spring/cycle';
import { turnToward, yawToward } from '../spring/walk';
import { openWalk, type Visit } from '../walkthrough';
import { follow, lightAt, workAt } from './cycle';
import { Room } from './room';
import { Sound } from './sound';
import { EYE, MAX_R, ROOM_R, SPEED, angleAt, keepInside, stepTo, sunAt, tourFrom, tourSpot, tourSun } from './walk';

export type { Visit };

/** 물방울이 떨어질 수 있는 간격(초) */
const BEAT = 1.1;

/**
 * host 안에 "모네의 하루" 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onWork는 빛이 다른 그림으로 옮겨 갈 때 불린다(밤에는 −1).
 */
export function openMonetRoom(host: HTMLElement, onTour: (on: boolean) => void, onWork: (work: number) => void): Visit {
  let beat = 0;
  let shown = -2;
  // 시각은 선 자리를 따라간다 — 그림을 따라 돌면 해가 움직이고, 서면 그 시각에 머문다
  let sun = 0;
  let toured = 0;
  let last = -1;
  return openWalk(host, onTour, {
    label: '수련이 뜬 연못을 모네의 그림 여섯 점이 둘러선 정원. 그림을 따라 걸으면 새벽부터 밤까지 해가 움직이는 3D 전시장',
    debug: 'monetRoom',
    start: { spot: tourSpot(0), time: 0, pitch: 0.12 },
    radius: ROOM_R,
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Room(canvas, small),
    voice: () => new Sound(),
    keepInside,
    stepTo,
    // 그림마다 멈춰 서고, 밤에는 달을 올려다본다. 직접 걷다가 놓으면 그 자리의 시각에서 이어 간다
    tour(at, time, dt) {
      if (time - last > 0.5) toured = tourFrom(sun);
      last = time;
      toured += dt;
      const to = tourSun(toured);
      const me = stepTo(at, tourSpot(to), 0.7 * dt);
      const a = angleAt(to);
      const { day } = lightAt(to);
      return {
        ...me,
        yaw: turnToward(at.yaw, yawToward(Math.cos(a) * ROOM_R - me.x, Math.sin(a) * ROOM_R - me.z), 0.5 * dt),
        pitch: at.pitch + (0.1 + 0.05 * (1 - day) - at.pitch) * Math.min(1, 0.5 * dt),
      };
    },
    frame(room, audio, at, time, dt, show) {
      sun = follow(sun, sunAt(at.x, at.z) ?? sun, dt);
      const light = lightAt(sun);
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
      room.draw(time, dt, light, at, show);
    },
  });
}
