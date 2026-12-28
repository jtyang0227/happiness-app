import { Ambience } from '../ambience';
import { dropAt } from '../spring/cycle';
import { turnToward } from '../spring/walk';
import { openWalk, type Visit } from '../walkthrough';
import { LOOK, LOOKS } from './looks';
import { Lake } from './room';
import { BACK, EYE, SPEED, START, fallAt, keepInside, onFloor, stepTo, tourSpot, type Stage } from './walk';

export type { Visit };

/** 물가에서 드문드문 울리는 음 */
const NOTES = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
/** 고요할 때와 지구가 하늘을 덮을 때의 화음 — 같은 음에서 한 음씩 어긋나며 낮아진다 */
const CALM = [98.0, 146.83, 220.0, 293.66];
const NEAR = [49.0, 73.42, 103.83, 146.83];

/**
 * host 안에 "내려오는 지구" 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onStage는 하늘의 단계가 바뀔 때 불린다.
 */
export function openSkyfall(host: HTMLElement, onTour: (on: boolean) => void, onStage: (name: Stage) => void): Visit {
  let shown: Stage | null = null;
  let tick = Math.floor(START / 0.8);
  let rumble = 0;
  return openWalk(host, onTour, {
    label: '벚꽃 핀 밤의 호숫가에서 머리 위로 또 하나의 지구가 내려와, 내가 선 지구와 맞닿는 3D 전시장',
    debug: 'skyfallRoom',
    start: { spot: { x: 0.9, z: 9.3 }, time: START, pitch: 0.24 },
    radius: BACK,
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Lake(canvas, small, LOOKS[LOOK]),
    voice: () => new Ambience(CALM, 4.5),
    keepInside,
    onFloor,
    stepTo,
    // 물가를 느리게 오가며 지구를 올려다본다. 하늘을 다 덮으면 고개를 더 든다
    tour(at, time, dt) {
      const fall = fallAt(time);
      return {
        ...stepTo(at, tourSpot(time), 0.7 * dt),
        yaw: turnToward(at.yaw, -fall.az + 0.16 * Math.sin(time * 0.09), 0.35 * dt),
        pitch: at.pitch + (0.16 + 0.3 * fall.lift * (1 - fall.front) + 0.04 * Math.sin(time * 0.11) - at.pitch) * Math.min(1, 0.35 * dt),
      };
    },
    frame(room, audio, at, time, dt, show) {
      const fall = fallAt(time);
      const weight = Math.max(0, fall.lift - fall.white);
      if (fall.name !== shown) {
        shown = fall.name;
        onStage(shown);
        const near = shown === '머리 위' || shown === '충돌';
        audio?.chord(near ? NEAR : CALM, shown === '빛' ? 1 : near ? 0.12 : 0.4);
        // 닿는 순간 — 호수 너머에서 낮은 울림이 겹쳐 온다
        if (shown === '충돌') [41.2, 55, 82.4].forEach((hz, i) => audio?.ping(at.x + i - 1, 1, at.z - 6, hz, 0.3, 7));
      }
      const k = Math.floor(time / 0.8);
      if (k !== tick) {
        tick = k;
        audio?.wash(Math.min(1, 0.06 + 0.35 * fall.rain + 0.5 * fall.front) * (1 - fall.white));
        const d = dropAt(tick, 0.34 * (1 - 0.8 * fall.front), 6);
        if (d) audio?.ping(at.x + d.x, 1.4, at.z + d.z, NOTES[tick % NOTES.length] * (1 - 0.5 * weight), 0.014 + 0.02 * d.strength, 2.6);
      }
      // 부딪힌 뒤에는 땅이 운다
      rumble -= dt;
      if (fall.front > 0.4 && fall.white < 0.6 && rumble < 0) {
        rumble = 1.7;
        audio?.ping(at.x + 3 * Math.sin(time * 3), 0.5, at.z - 4, 38 + 14 * Math.abs(Math.sin(time)), 0.16 * fall.front, 3);
      }
      audio?.listen(at.x, at.z, at.yaw);
      room.draw(time, dt, fall, show);
    },
  });
}
