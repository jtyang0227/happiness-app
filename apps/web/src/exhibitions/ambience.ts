/**
 * 그림 전시실과 비 오는 들이 같이 쓰는 소리 — 음원 파일 없이 여기서 만든다.
 * 낮게 깔리는 화음, 넓은 방의 울림, 발소리, 한 번 울리는 음, 빗소리.
 */
export class Ambience {
  protected readonly ctx = new AudioContext();
  private readonly out: GainNode;
  private readonly room: ConvolverNode;
  private readonly pad: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly voices: OscillatorNode[] = [];
  private readonly noise: AudioBuffer;
  private bed?: { gain: GainNode; tone: BiquadFilterNode };

  /** chord = 깔리는 네 음(Hz), echo = 울림의 길이(초) */
  constructor(chord: number[], echo: number) {
    const { ctx } = this;
    const guard = ctx.createDynamicsCompressor();
    guard.connect(ctx.destination);
    this.out = new GainNode(ctx, { gain: 0 });
    this.out.connect(guard);
    this.room = new ConvolverNode(ctx, { buffer: this.tail(echo) });
    this.room.connect(new GainNode(ctx, { gain: 0.9 })).connect(this.out);
    this.noise = this.tail(0.25);

    this.tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 700, Q: 0.4 });
    this.pad = new GainNode(ctx, { gain: 0.2 });
    this.tone.connect(this.pad);
    this.pad.connect(this.out);
    this.pad.connect(this.room);
    // 음마다 조금 어긋난 두 줄 — 천천히 울렁인다
    for (let i = 0; i < 8; i += 1) {
      const o = new OscillatorNode(ctx, { type: i < 4 ? 'sine' : 'triangle', frequency: chord[i % 4], detune: i < 4 ? -5 : 6 });
      o.connect(new GainNode(ctx, { gain: (i < 4 ? 0.15 : 0.04) / (1 + (i % 4) * 0.4) })).connect(this.tone);
      o.start();
      this.voices.push(o);
    }
  }

  private tail(seconds: number) {
    const n = Math.floor(seconds * this.ctx.sampleRate);
    const b = this.ctx.createBuffer(2, n, this.ctx.sampleRate);
    for (let c = 0; c < 2; c += 1) {
      const d = b.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < n; i += 1) {
        soft += (Math.random() * 2 - 1 - soft) * 0.4;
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

  /** 고른 잡음 3초 — 되풀이해 쓴다 */
  private hiss() {
    const { ctx } = this;
    const n = ctx.sampleRate * 3;
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c += 1) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i += 1) d[i] = Math.random() * 2 - 1;
    }
    return new AudioBufferSourceNode(ctx, { buffer: b, loop: true });
  }

  /** 고르게 깔리는 소리(빗소리) — level 0~1, 0이면 들리지 않는다. ease는 바뀌는 데 걸리는 시간. 처음 부를 때 만든다 */
  wash(level: number, ease = 1.5) {
    const { ctx } = this;
    if (!this.bed) {
      const s = this.hiss();
      const tone = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 2400, Q: 0.35 });
      const gain = new GainNode(ctx, { gain: 0 });
      s.connect(tone).connect(gain).connect(this.out);
      s.start();
      this.bed = { gain, tone };
    }
    this.bed.gain.gain.setTargetAtTime(level > 0 ? 0.015 + 0.085 * level : 0, ctx.currentTime, ease);
    this.bed.tone.frequency.setTargetAtTime(1700 + 2300 * level, ctx.currentTime, ease);
  }

  /** 파도가 한 번 밀려왔다 쓸려 간다 */
  surf(seconds: number) {
    const { ctx } = this;
    const now = ctx.currentTime;
    const s = this.hiss();
    const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 260, Q: 0.5 });
    tone.frequency.linearRampToValueAtTime(2600, now + seconds * 0.4);
    tone.frequency.linearRampToValueAtTime(300, now + seconds);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.linearRampToValueAtTime(0.16, now + seconds * 0.4);
    g.gain.linearRampToValueAtTime(0, now + seconds);
    s.connect(tone).connect(g);
    g.connect(this.out);
    g.connect(this.room);
    s.start(now);
    s.stop(now + seconds);
    s.onended = () => g.disconnect();
  }

  /** 화음을 천천히 바꾼다 */
  chord(notes: number[], bright: number) {
    const now = this.ctx.currentTime;
    this.voices.forEach((o, i) => o.frequency.setTargetAtTime(notes[i % 4], now, 1.4));
    this.tone.frequency.setTargetAtTime(380 + 900 * bright, now, 1.2);
  }

  /** 듣는 자리와 방향 */
  listen(x: number, z: number, yaw: number) {
    const now = this.ctx.currentTime;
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

  private place(x: number, y: number, z: number) {
    const p = new PannerNode(this.ctx, { positionX: x, positionY: y, positionZ: z, refDistance: 3, rolloffFactor: 0.7 });
    p.connect(this.out);
    p.connect(this.room);
    return p;
  }

  /** 한 자리에서 한 번 울리는 음 */
  ping(x: number, y: number, z: number, hz: number, gain: number, seconds: number) {
    const now = this.ctx.currentTime;
    const o = new OscillatorNode(this.ctx, { frequency: hz });
    const g = new GainNode(this.ctx, { gain: 0 });
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    const p = this.place(x, y, z);
    o.connect(g).connect(p);
    o.start(now);
    o.stop(now + seconds);
    o.onended = () => p.disconnect();
  }

  /** 단단한 바닥을 딛는 소리 — 방이 넓을수록 길게 울린다 */
  foot(x: number, z: number) {
    const now = this.ctx.currentTime;
    const s = new AudioBufferSourceNode(this.ctx, { buffer: this.noise, playbackRate: 0.8 + Math.random() * 0.3 });
    const f = new BiquadFilterNode(this.ctx, { type: 'bandpass', frequency: 420 + Math.random() * 160, Q: 1.1 });
    const g = new GainNode(this.ctx, { gain: 0.5 });
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    const p = this.place(x, 0.05, z);
    s.connect(f).connect(g).connect(p);
    s.start(now);
    s.stop(now + 0.16);
    s.onended = () => p.disconnect();
  }
}
