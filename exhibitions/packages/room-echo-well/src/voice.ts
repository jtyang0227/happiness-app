import { RIM, cameraFor, echoes, heightOf, mix, type Vec } from './well';

/** 울림을 미리 세어 두는 자리. 바닥, 가운데, 맨 윗단 */
const ROOMS: readonly Vec[] = [[0, 0.3, -0.6], [0, RIM * 0.5, -14.5], [0, RIM + 1.5, 27]];
const RAYS = 150;
const EAR = cameraFor(2).eye;

/** 잡음을 거르는 높이(Hz)와 좁기, 길이(초), 크기 */
interface Strike { pitch: number; ring: number; length: number; level: number }
const SCRATCH: Strike = { pitch: 900, ring: 5, length: 0.05, level: 1.2 };
const STEP: Strike = { pitch: 320, ring: 2, length: 0.06, level: 0.5 };
const DROP: Strike = { pitch: 1250, ring: 14, length: 0.12, level: 4 };
const STAFF: Strike = { pitch: 680, ring: 9, length: 0.1, level: 4 };
const CLAP: Strike = { pitch: 1100, ring: 0.8, length: 0.07, level: 3 };

/** 우물의 소리. 녹음이 아니라 짧은 잡음을 걸러 만들고, 울림은 우물의 모양에서 센다. 사람이 단추를 누른 뒤에만 만든다 */
export class Voice {
  private readonly ctx = new AudioContext();
  private readonly out: DynamicsCompressorNode;
  private readonly noise: AudioBuffer;
  private readonly rooms: ConvolverNode[] = [];
  private pending = 0;

  constructor() {
    const { ctx } = this;
    this.out = ctx.createDynamicsCompressor();
    this.out.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.count();
  }

  /** 울림을 한 자리씩 나누어 센다. 한꺼번에 세면 그림이 멈칫한다 */
  private count(): void {
    const at = ROOMS[this.rooms.length];
    if (!at) return;
    this.pending = window.setTimeout(() => {
      const room = this.ctx.createConvolver();
      room.buffer = this.respond(at);
      const wet = this.ctx.createGain();
      wet.gain.value = 0.8;
      room.connect(wet).connect(this.out);
      this.rooms.push(room);
      this.count();
    }, 60);
  }

  private respond(at: Vec): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(2, rate * 3, rate);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
    echoes(at, EAR, RAYS).forEach(({ late, level, pan, bounce }, k) => {
      const start = Math.floor(late * rate), soft = 5 + bounce * 3;
      // 여러 번 부딪힌 소리일수록 무디다
      for (let j = 0; j < 40 && start + j < left.length; j++) {
        const v = (k % 2 ? -level : level) * Math.exp(-j / soft);
        left[start + j]! += v * (1 - pan) * 0.5;
        right[start + j]! += v * (1 + pan) * 0.5;
      }
    });
    return buffer;
  }

  private play({ pitch, ring, length, level }: Strike, at: Vec, echo: boolean): void {
    const { ctx } = this;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const body = ctx.createBiquadFilter();
    body.type = 'bandpass';
    body.frequency.value = pitch;
    body.Q.value = ring;
    const fade = ctx.createGain();
    fade.gain.setValueAtTime(level, now);
    fade.gain.exponentialRampToValueAtTime(0.0001, now + length);
    source.connect(body).connect(fade);
    const far = Math.hypot(at[0] - EAR[0], at[1] - EAR[1], at[2] - EAR[2]);
    const direct = ctx.createGain();
    direct.gain.value = 1 / (1 + far / 30);
    const side = ctx.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, (at[0] - EAR[0]) / Math.max(far, 1)));
    fade.connect(direct).connect(side).connect(this.out);
    const room = this.rooms[Math.min(this.rooms.length - 1, Math.round(heightOf(at) * (ROOMS.length - 1)))];
    if (echo && room) fade.connect(room);
    source.onended = () => { fade.disconnect(); side.disconnect(); };
    source.start(now, Math.random() * 0.8);
    source.stop(now + length + 0.05);
  }

  /** 아래를 두드리면 낮고, 위를 두드리면 높다 */
  knock(at: Vec): void { this.play({ pitch: mix(190, 520, heightOf(at)), ring: 2.2, length: 0.16, level: 5 }, at, true); }
  clap(at: Vec): void { this.play(CLAP, at, true); }
  answer(at: Vec): void { this.play(STAFF, at, true); }
  drop(at: Vec): void { this.play(DROP, at, true); }
  scratch(at: Vec): void { this.play(SCRATCH, at, false); }
  step(at: Vec): void { this.play(STEP, at, false); }

  resume(): void { void this.ctx.resume(); }
  pause(): void { void this.ctx.suspend(); }
  close(): void {
    window.clearTimeout(this.pending);
    void this.ctx.close();
  }
}
