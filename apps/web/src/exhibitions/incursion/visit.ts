import { Ambience } from '../ambience';
import { turnToward } from '../spring/walk';
import { openWalk, type Visit } from '../walkthrough';
import { Rooftop } from './room';
import { BURSTS, JETS, SHOTS } from './volley';
import { BACK, EYE, SPEED, START, TOUCH, keepInside, momentAt, onFloor, stepTo, tourSpot, type Stage } from './walk';

export type { Visit };

/** 땅울림이 오는 순간(시계)과 크기 — 다가올수록 잦고 크다 */
const RUMBLES = [[-15, 0.16], [-5, 0.24], [3, 0.32], [9, 0.4], [14, 0.5], [18.5, 0.58], [23, 0.5], [29, 0.36]];

/** 저녁, 포화, 충돌 뒤의 화음 — 같은 음에서 한 음씩 어긋나며 낮아졌다가 넓게 열린다 */
const DUSK = [73.42, 110.0, 174.61, 220.0];
const WAR = [55.0, 82.41, 116.54, 155.56];
const LIGHT = [65.41, 130.81, 196.0, 329.63];

const ease = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * host 안에 "인커전" 방을 연다. WebGL을 못 쓰는 브라우저에서는 예외를 던진다.
 * onTour는 자동 관람이 켜지고 꺼질 때, onStage는 장면의 단계가 바뀔 때 불린다.
 */
export function openIncursion(host: HTMLElement, onTour: (on: boolean) => void, onStage: (name: Stage) => void): Visit {
  let shown: Stage | null = null;
  let before = momentAt(START).clock;
  let gaze = 0;
  let pull = 0;
  // 안내 글을 읽는 동안에는 떨어지는 지구가 멀리 머문다 — 들어선 사람이 처음부터 본다
  let entered = false;
  let waited = 0;
  const story = (time: number) => momentAt(time - waited);
  return openWalk(host, onTour, {
    label: '해 질 녘 기와지붕 위에서, 저녁 하늘 멀리 뜬 또 하나의 지구가 천천히 떨어져 거꾸로 선 서울이 되고 발아래의 서울과 부딪히는 3D 전시장',
    debug: 'incursionRoom',
    start: { spot: { x: 0, z: 4.2 }, time: START, pitch: 0.24 },
    radius: BACK,
    eye: EYE,
    speed: SPEED,
    stage: (canvas, small) => new Rooftop(canvas, small),
    voice: () => { entered = true; return new Ambience(DUSK, 5.5); },
    keepInside,
    onFloor,
    stepTo,
    // 지붕을 느리게 오가며 떨어지는 지구를 본다. 하늘을 덮으며 다가올 때와 로켓이 솟을 때는 고개를 든다
    tour(at, time, dt) {
      const { clock } = story(time);
      const up = 0.37 * (1 - ease(26, 36, clock)) + 0.34 * ease(-6, 12, clock) * (1 - ease(21, 30, clock)) + ease(40, 50, clock) * (1 - ease(57, 63, clock));
      return {
        ...stepTo(at, tourSpot(time), 0.5 * dt),
        yaw: turnToward(at.yaw, 0.2 * Math.sin(time * 0.075) * (1 - ease(58, 64, clock)), 0.3 * dt),
        pitch: at.pitch + (0.12 + 0.32 * up + 0.03 * Math.sin(time * 0.13) - at.pitch) * Math.min(1, 0.4 * dt),
      };
    },
    // 올려다보면 둘레의 기와와 불씨가 머리 위 도시로 끌려 올라간다
    sense(me) {
      gaze = ease(0.42, 0.8, me.pitch);
    },
    frame(room, audio, at, time, dt, show) {
      if (!entered) {
        const { clock } = story(time);
        waited += dt * (clock > -14 ? 1 : clock > -20 ? 0.92 : 0);
      }
      const now = story(time);
      pull += (gaze - pull) * (1 - Math.exp(-dt * 0.9));
      if (now.name !== shown) {
        shown = now.name;
        onStage(shown);
        audio?.chord(shown === '빛' ? LIGHT : shown === '포화' || shown === '발사' ? WAR : DUSK, shown === '빛' ? 0.9 : shown === '충돌' ? 0.55 : shown === '낙하' ? 0.34 : 0.2);
      }
      if (audio && now.clock > before) {
        const passed = (t: number) => before < t && t <= now.clock;
        const far = (x: number, z: number) => 1 / (1 + Math.hypot(x, z) / 160);
        // 떨어지는 동안 발밑에서 올라오는 낮은 울림
        RUMBLES.forEach(([t, loud], i) => {
          if (!passed(t)) return;
          [32.7, 41.2, 49].forEach((hz, k) => audio.ping(at.x + (k - 1) * 3, -1, at.z - 6, hz - i * 0.7, loud * (1 - 0.25 * k), 7));
          if (i > 3) audio.surf(6 + i * 0.5);
        });
        // 폭발은 멀수록 작고 낮게, 솟는 로켓과 스치는 전투기는 바람 소리로
        BURSTS.forEach((b, i) => {
          if (passed(b.time + 0.4)) audio.ping(at.x + b.x * 0.03, b.side ? 6 : 0, at.z + b.z * 0.03, 31 + (i % 5) * 4.3, 0.12 + 0.62 * far(b.x, b.z), 3.4);
        });
        SHOTS.forEach((s, i) => { if (s.wide > 8.8 && i % 3 === 0 && passed(s.start)) audio.surf(4.2); });
        JETS.forEach((j, i) => { if (i !== 1 && i !== 4 && passed(j.start + j.span * 0.32)) audio.surf(3.4); });
        if (passed(TOUCH)) [27.5, 36.7, 41.2, 55].forEach((hz, i) => audio.ping(at.x + i - 1.5, 2, at.z - 5, hz, 0.42, 9));
        if (passed(TOUCH + 0.6)) audio.surf(13);
      }
      before = now.clock;
      // 바람은 다가오는 지구가 공기를 밀 때 한 번 세졌다가 잦아든다
      audio?.wash(Math.min(1, 0.08 + 0.42 * ease(-8, 18, now.clock) * (1 - ease(22, 38, now.clock)) + 0.3 * now.drift + 0.5 * ease(0, 4, now.boom)) * (1 - now.white));
      audio?.listen(at.x, at.z, at.yaw);
      room.draw(at, time, dt, now, pull, show);
    },
  });
}
