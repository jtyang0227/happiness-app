import { Ambience } from '../ambience';
import { dropAt } from '../spring/cycle';
import { turnToward, yawToward } from '../spring/walk';
import { openWalk, type Visit } from '../walkthrough';
import { Grove } from './room';
import { EYE, GROVE_R, SPEED, START, glowAt, keepInside, stepTo, swarmAt, tourSpot, type Swarm } from './walk';

export type { Visit };

/** 숲의 박자(초) — 그리기(room.ts의 BEAT)와 같은 값 */
const BEAT = 2.6;
/** 박자마다 울리는 음 — 다섯 음을 오르내린다 */
const NOTES = [293.66, 349.23, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23];
/** 혼자 깜빡이는 반딧불이 내는 높은 음 */
const HIGH = [1174.66, 1396.91, 1567.98, 1760.0, 2093.0];
const CHORD = [73.42, 110.0, 146.83, 174.61];

/**
 * host 안에 "반딧불 대숲" 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onGlow는 반딧불의 박자 이름이 바뀔 때 불린다.
 */
export function openFireflyGrove(host: HTMLElement, onTour: (on: boolean) => void, onGlow: (name: string) => void): Visit {
  let beat = Math.floor(START / BEAT);
  let tick = Math.floor(START / 0.65);
  let shown = '';
  let swarm: Swarm = { x: 0, z: 0, near: 0, together: 0 };
  return openWalk(host, onTour, {
    label: '밤의 대숲에 반딧불이 저마다 깜빡이다가 한 박자로 모이고, 얕은 물에 그 빛이 비치는 3D 전시장',
    debug: 'fireflyRoom',
    start: { spot: { x: 0, z: 2.2 }, time: START, pitch: 0.04 },
    radius: GROVE_R,
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Grove(canvas, small),
    voice: () => new Ambience(CHORD, 3.6),
    keepInside,
    stepTo,
    // 가만히 서 있는 것이 관람인 방 — 모인 반딧불을 자동 관람이 흩뜨리지 않게 오래 기다린다
    idle: 60,
    sense(me, dt) {
      swarm = swarmAt(swarm, me, me.touring ? 0 : me.still, dt);
    },
    // 빈터와 숲 안쪽을 꽃잎 모양으로 천천히 오간다. 조금 앞을 보며 걷는다
    tour(at, time, dt) {
      const me = stepTo(at, tourSpot(time), 1.0 * dt);
      const ahead = tourSpot(time + 7);
      return {
        ...me,
        yaw: turnToward(at.yaw, yawToward(ahead.x - me.x, ahead.z - me.z), 0.45 * dt),
        pitch: at.pitch + (0.05 + 0.1 * Math.sin(time * 0.05) - at.pitch) * Math.min(1, 0.5 * dt),
      };
    },
    frame(room, audio, at, time, dt, show) {
      const glow = glowAt(time);
      room.sync = glow.sync;
      room.swarm = swarm;
      if (glow.name !== shown) {
        shown = glow.name;
        onGlow(shown);
        audio?.wash(0.12);
      }
      // 박자가 모일수록 숲의 박자에 맞춰 낮은 음이 또렷해진다
      const b = Math.floor(time / BEAT);
      if (b !== beat) {
        beat = b;
        const chorus = Math.max(glow.sync, swarm.together);
        if (chorus > 0.3) audio?.ping(at.x, 2.5, at.z - 3, NOTES[beat % NOTES.length], 0.02 + 0.05 * chorus, 2.4);
      }
      // 제각각일 때는 가까운 반딧불 하나가 드문드문 높은 음을 낸다
      const k = Math.floor(time / 0.65);
      if (k !== tick) {
        tick = k;
        const d = dropAt(tick, 0.16 + 0.3 * (1 - glow.sync), 5);
        if (d) audio?.ping(at.x + d.x, 1.2, at.z + d.z, HIGH[tick % HIGH.length], 0.012 + 0.02 * d.strength, 1.4);
      }
      audio?.listen(at.x, at.z, at.yaw);
      room.draw(time, dt, show);
    },
  });
}
