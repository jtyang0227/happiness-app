import type { Mood } from './cycle';

/** 소리는 전부 여기서 만든다(음원 파일 없음). 물방울은 떨어진 자리에서 들린다 */
const NOTES = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 440, 523.25];

export class Sound {
  private readonly ctx = new AudioContext();
  private readonly out: GainNode;
  private readonly room: ConvolverNode;
  private readonly spring: GainNode;
  private readonly hum: GainNode;
  private readonly tone: BiquadFilterNode;

  constructor() {
    const { ctx } = this;
    const guard = ctx.createDynamicsCompressor();
    guard.connect(ctx.destination);
    this.out = new GainNode(ctx, { gain: 0 });
    this.out.connect(guard);
    this.room = new ConvolverNode(ctx, { buffer: this.echo(3.8) });
    this.room.connect(new GainNode(ctx, { gain: 0.7 })).connect(this.out);

    const hiss = new AudioBufferSourceNode(ctx, { buffer: this.noise(4), loop: true });
    this.tone = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 420, Q: 0.7 });
    this.spring = new GainNode(ctx, { gain: 0 });
    hiss.connect(this.tone).connect(this.spring).connect(this.out);
    this.spring.connect(this.room);
    hiss.start();

    this.hum = new GainNode(ctx, { gain: 0 });
    for (const [frequency, gain] of [[73.42, 0.5], [73.9, 0.4], [110, 0.25], [146.6, 0.12]]) {
      const o = new OscillatorNode(ctx, { frequency });
      o.connect(new GainNode(ctx, { gain })).connect(this.hum);
      o.start();
    }
    this.hum.connect(this.out);
    this.hum.connect(this.room);
  }

  private noise(seconds: number) {
    const b = this.ctx.createBuffer(1, seconds * this.ctx.sampleRate, this.ctx.sampleRate);
    b.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });
    return b;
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

  follow(mood: Mood, x: number, z: number, yaw: number) {
    const now = this.ctx.currentTime;
    const near = 1 / (1 + Math.hypot(x, z) * 0.18);
    this.spring.gain.setTargetAtTime(0.16 * mood.well * near + 0.006, now, 0.3);
    this.tone.frequency.setTargetAtTime(320 + 620 * mood.well, now, 0.5);
    this.hum.gain.setTargetAtTime(0.05 + 0.13 * Math.min(1, mood.rise), now, 0.5);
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

  private ping(x: number, z: number, from: number, to: number, gain: number, seconds: number) {
    const { ctx } = this;
    const now = ctx.currentTime;
    const o = new OscillatorNode(ctx, { frequency: from });
    o.frequency.exponentialRampToValueAtTime(to, now + 0.05);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.linearRampToValueAtTime(gain, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    const p = new PannerNode(ctx, { positionX: x, positionY: 0.1, positionZ: z, refDistance: 3, rolloffFactor: 0.7 });
    o.connect(g).connect(p);
    p.connect(this.out);
    p.connect(this.room);
    o.start(now);
    o.stop(now + seconds);
    o.onended = () => p.disconnect();
  }

  drop(x: number, z: number, pitch: number, strength: number) {
    const f = NOTES[Math.min(NOTES.length - 1, Math.floor(pitch * NOTES.length))];
    this.ping(x, z, f * 0.94, f, 0.17 * strength, 1.6);
    this.ping(x, z, f * 2.3, f * 3.01, 0.035 * strength, 0.35);
  }

  foot(x: number, z: number) {
    this.ping(x, z, 190 + Math.random() * 60, 330, 0.035, 0.16);
  }
}
