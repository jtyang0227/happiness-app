import { Ambience } from '../ambience';
import { dropAt } from '../spring/cycle';
import { turnToward } from '../spring/walk';
import { openWalk, type Visit } from '../walkthrough';
import { Parlor } from './room';
import { EYE, HALF, SPEED, START, keepInside, onFloor, seasonAt, stepTo, tourSpot, type SeasonName } from './walk';

export type { Visit };

/** 계절마다 깔리는 화음과 밝기 — 봄 · 여름 · 가을 · 겨울 */
const CHORDS: [number[], number][] = [
  [[98.0, 146.83, 220.0, 293.66], 0.6],
  [[82.41, 123.47, 164.81, 246.94], 0.4],
  [[87.31, 130.81, 196.0, 261.63], 0.5],
  [[73.42, 110.0, 164.81, 220.0], 0.25],
];
/** 계절마다 드문드문 울리는 음 — 일본 다섯 음(요나누키)에서 고른 것 */
const NOTES = [
  [587.33, 659.25, 739.99, 880.0, 987.77],
  [493.88, 554.37, 659.25, 739.99, 830.61],
  [523.25, 587.33, 698.46, 783.99, 880.0],
  [440.0, 493.88, 587.33, 659.25, 880.0],
];
const BEAT = 0.8;

/**
 * host 안에 "에도의 사계" 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onSeason은 계절이 바뀔 때 불린다.
 */
export function openEdoSeasons(host: HTMLElement, onTour: (on: boolean) => void, onSeason: (name: SeasonName) => void): Visit {
  let beat = Math.floor(START / BEAT);
  let shown = '';
  return openWalk(host, onTour, {
    label: '네 벽에 히로시게의 판화 열두 점이 계절마다 세 점씩 걸리고, 방 안에 꽃잎·비·단풍·눈이 차례로 내리는 3D 전시장',
    debug: 'edoRoom',
    start: { spot: { x: 0, z: 2.4 }, time: START, pitch: 0.1 },
    radius: HALF,
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Parlor(canvas, small),
    voice: () => new Ambience(CHORDS[0][0], 3.2),
    keepInside,
    onFloor,
    stepTo,
    // 지금 계절의 벽 앞에 서서 세 점을 따라 천천히 옆으로 걷는다
    tour(at, time, dt) {
      const to = tourSpot(time);
      const me = stepTo(at, to, 1.2 * dt);
      return {
        ...me,
        yaw: turnToward(at.yaw, to.yaw, 0.7 * dt),
        pitch: at.pitch + (0.12 - at.pitch) * Math.min(1, 0.5 * dt),
      };
    },
    frame(room, audio, at, time, dt, show) {
      const season = seasonAt(time);
      room.light = season.lit;
      if (season.name !== shown) {
        shown = season.name;
        onSeason(season.name);
        audio?.chord(...CHORDS[season.wall]);
        // 여름에는 빗소리가 깔린다
        audio?.wash(season.wall === 1 ? 0.5 : 0.04);
      }
      const b = Math.floor(time / BEAT);
      if (b !== beat) {
        beat = b;
        const d = dropAt(beat, 0.22, 4.5);
        if (d) audio?.ping(at.x + d.x, 1.4, at.z + d.z, NOTES[season.wall][beat % 5], 0.018 + 0.03 * d.strength, 2.2);
      }
      audio?.listen(at.x, at.z, at.yaw);
      room.draw(time, dt, show);
    },
  });
}
