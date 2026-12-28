import { Ambience } from '../ambience';
import { dropAt } from '../spring/cycle';
import { turnToward, yawToward } from '../spring/walk';
import { openWalk, type Visit } from '../walkthrough';
import { Field } from './room';
import { EYE, FIELD_R, SPEED, START, fallRate, keepInside, rainAt, stepTo, tourSpot } from './walk';

export type { Visit };

/** 빗방울이 음을 낼 수 있는 간격(초) */
const BEAT = 0.45;
/** 빗방울이 내는 음 — 다섯 음 */
const NOTES = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
const CHORD = [73.42, 110.0, 146.83, 220.0];

/**
 * host 안에 "비" 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onRain은 비의 굵기 이름이 바뀔 때 불린다.
 */
export function openRainField(host: HTMLElement, onTour: (on: boolean) => void, onRain: (name: string) => void): Visit {
  let beat = Math.floor(START / BEAT);
  let shown = '';
  // 비는 방의 시계와 따로 흐른다 — 꾹 누르면 멈추고, 놓으면 잠깐 빨라진다
  let lag = 0;
  let rate = 1;
  let held = false;
  let since = 99;
  return openWalk(host, onTour, {
    label: '어두운 들에 빗줄기가 빛의 실처럼 내리고, 젖은 바닥에 물결이 번지는 3D 전시장',
    debug: 'rainRoom',
    start: { spot: { x: 0, z: 9 }, time: START, pitch: 0.05 },
    radius: FIELD_R,
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Field(canvas, small),
    voice: () => new Ambience(CHORD, 4.2),
    keepInside,
    stepTo,
    hold(on) {
      held = on;
      since = 0;
    },
    // 들을 꽃잎 모양으로 천천히 돈다. 조금 앞을 보며 걷는다
    tour(at, time, dt) {
      const me = stepTo(at, tourSpot(time), 1.1 * dt);
      const ahead = tourSpot(time + 7);
      return {
        ...me,
        yaw: turnToward(at.yaw, yawToward(ahead.x - me.x, ahead.z - me.z), 0.5 * dt),
        pitch: at.pitch + (0.07 + 0.09 * Math.sin(time * 0.06) - at.pitch) * Math.min(1, 0.5 * dt),
      };
    },
    frame(room, audio, at, time, dt, show) {
      if (since === 0) audio?.wash(held ? 0 : 1, 0.12);
      since += dt;
      rate = fallRate(rate, held, since, dt);
      lag += dt * (1 - rate);
      const rain = rainAt(time - lag);
      room.rain = rain.amount;
      room.fall(time - lag, rate, held ? since : 0);
      if (rain.name !== shown) {
        shown = rain.name;
        onRain(shown);
        audio?.wash(rain.amount);
      }
      const b = Math.floor(time / BEAT);
      if (b !== beat && !held) {
        beat = b;
        audio?.wash(rain.amount);
        // 가까이 떨어진 빗방울 하나가 음을 낸다
        const d = dropAt(beat, 0.25 + 0.5 * rain.amount, 6);
        if (d) audio?.ping(at.x + d.x, 0.1, at.z + d.z, NOTES[beat % NOTES.length], 0.03 + 0.04 * d.strength, 1.8);
      }
      audio?.listen(at.x, at.z, at.yaw);
      room.draw(time, dt, show);
    },
  });
}
