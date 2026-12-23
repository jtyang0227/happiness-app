import type { Light } from './cycle';

/** 소리는 전부 여기서 만든다(음원 파일 없음). 빛이 그림을 옮겨 갈 때마다 화음이 바뀐다 */
const CHORDS = [
  [146.83, 220.0, 329.63, 440.0],   // 새벽
  [146.83, 220.0, 369.99, 493.88],  // 아침
  [196.0, 293.66, 392.0, 493.88],   // 한낮
  [164.81, 246.94, 392.0, 493.88],  // 오후
  [130.81, 196.0, 329.63, 392.0],   // 저녁
  [110.0, 220.0, 329.63, 392.0],    // 해질녘
];
const NIGHT = [73.42, 146.83, 220.0, 329.63];
const NOTES = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 880];

export class Sound {
  private readonly ctx = new AudioContext();
  private readonly out: GainNode;
  private readonly room: ConvolverNode;
  private readonly pad: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly voices: OscillatorNode[] = [];
  private chord = -2;

  constructor() {
    const { ctx } = this;
    const guard = ctx.createDynamicsCompressor();
    guard.connect(ctx.destination);
    this.out = new GainNode(ctx, { gain: 0 });
    this.out.connect(guard);
    this.room = new ConvolverNode(ctx, { buffer: this.echo(4.2) });
    this.room.connect(new GainNode(ctx, { gain: 0.8 })).connect(this.out);

    this.tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 900, Q: 0.4 });
    this.pad = new GainNode(ctx, { gain: 0 });
    this.tone.connect(this.pad);
    this.pad.connect(this.out);
    this.pad.connect(this.room);
    // 음마다 조금 어긋난 두 줄 — 천천히 울렁인다
    for (let i = 0; i < 8; i += 1) {
      const o = new OscillatorNode(ctx, { type: i < 4 ? 'sine' : 'triangle', frequency: CHORDS[1][i % 4], detune: i < 4 ? -4 : 5 });
      o.connect(new GainNode(ctx, { gain: (i < 4 ? 0.16 : 0.05) / (1 + (i % 4) * 0.35) })).connect(this.tone);
      o.start();
      this.voices.push(o);
    }
  }

  private echo(seconds: number) {
    const n = Math.floor(seconds * this.ctx.sampleRate);
    const b = this.ctx.createBuffer(2, n, this.ctx.sampleRate);
    for (let c = 0; c < 2; c += 1) {
      const d = b.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < n; i += 1) {
        soft += (Math.random() * 2 - 1 - soft) * 0.35;
        d[i] = soft * (1 - i / n) ** 3;
      }
    }
    return b;
  }

  on(yes: boolean) {
    if (yes) void this.ctx.resume();
    this.out.gain.setTargetAtTime(yes ? 0.8 : 0, this.ctx.currentTime, 0.4);
  }

  /** 화면이 가려지면 멈춘다 */
  rest(yes: boolean) {
    void (yes ? this.ctx.suspend() : this.ctx.resume());
  }

  close() {
    void this.ctx.close();
  }

  /** work = 지금 빛 받는 그림 번호 */
  follow(light: Light, work: number, x: number, z: number, yaw: number) {
    const now = this.ctx.currentTime;
    const next = light.day < 0.35 ? -1 : work;
    if (next !== this.chord) {
      this.chord = next;
      const notes = next < 0 ? NIGHT : CHORDS[next];
      this.voices.forEach((o, i) => o.frequency.setTargetAtTime(notes[i % 4], now, 1.1));
    }
    this.pad.gain.setTargetAtTime(0.16 + 0.1 * light.day, now, 0.8);
    this.tone.frequency.setTargetAtTime(380 + 700 * light.day, now, 0.9);
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.setTargetAtTime(x, now, 0.05);
      l.positionY.setTargetAtTime(1.6, now, 0.05);
      l.positionZ.setTargetAtTime(z, now, 0.05);
      l.forwardX.setTargetAtTime(-Math.sin(yaw), now, 0.05);
      l.forwardZ.setTargetAtTime(-Math.cos(yaw), now, 0.05);
    } else {
      l.setPosition(x, 1.6, z);
      l.setOrientation(-Math.sin(yaw), 0, -Math.cos(yaw), 0, 1, 0);
    }
  }

  private ping(x: number, y: number, z: number, from: number, to: number, gain: number, seconds: number) {
    const { ctx } = this;
    const now = ctx.currentTime;
    const o = new OscillatorNode(ctx, { frequency: from });
    o.frequency.exponentialRampToValueAtTime(to, now + 0.05);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.linearRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    const p = new PannerNode(ctx, { positionX: x, positionY: y, positionZ: z, refDistance: 3, rolloffFactor: 0.7 });
    o.connect(g).connect(p);
    p.connect(this.out);
    p.connect(this.room);
    o.start(now);
    o.stop(now + seconds);
    o.onended = () => p.disconnect();
  }

  /** 연못에 떨어지는 물방울 */
  drop(x: number, z: number, pitch: number, strength: number) {
    const f = NOTES[Math.min(NOTES.length - 1, Math.floor(pitch * NOTES.length))];
    this.ping(x, 0.1, z, f * 0.95, f, 0.11 * strength, 1.8);
  }

  /** 빛이 새 그림에 닿을 때 그쪽 벽에서 한 번 울린다 */
  bell(x: number, z: number, work: number) {
    const f = CHORDS[work][2] * 2;
    this.ping(x, 2.5, z, f, f, 0.07, 3.2);
    this.ping(x, 2.5, z, f * 1.5, f * 1.5, 0.03, 2.4);
  }

  foot(x: number, z: number) {
    this.ping(x, 0.1, z, 190 + Math.random() * 60, 330, 0.03, 0.16);
  }
}
