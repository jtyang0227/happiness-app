import { TONES, loudness } from './dune';

/** 배음의 비와 세기. 작은 스피커에서도 음이 들리게 위쪽을 조금 남긴다 */
const PARTIALS = [[1, 0.5], [2, 0.3], [3, 0.17], [4, 0.07], [5.02, 0.03]] as const;

/** 모래의 소리. 녹음이 아니라 흐르는 양에 맞춰 만들어 낸다. 사람이 단추를 누른 뒤에만 만든다 */
export class Voice {
  private readonly ctx = new AudioContext();
  private readonly tones: GainNode[];
  private readonly hiss: GainNode;

  constructor() {
    const { ctx } = this;
    const out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
    const mix = ctx.createGain();
    mix.gain.value = 0.9;
    mix.connect(out);
    // 큰 콘크리트 방의 울림
    const room = ctx.createConvolver();
    room.buffer = this.noise(4.5, 2, (f) => (1 - f) ** 2.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.34;
    mix.connect(room).connect(wet).connect(out);

    const rub = this.noise(3, 1, () => 1);
    this.tones = TONES.map((hz, i) => {
      const level = ctx.createGain();
      level.gain.value = 0;
      for (const [ratio, amount] of PARTIALS) {
        const wave = ctx.createOscillator();
        wave.frequency.value = hz * ratio;
        wave.detune.value = Math.random() * 10 - 5;
        const part = ctx.createGain();
        part.gain.value = amount;
        wave.connect(part).connect(level);
        wave.start();
      }
      // 알갱이가 서로 비비며 떨리는 느낌: 느린 잡음으로 크기를 흔든다
      const shake = ctx.createGain();
      shake.gain.value = 0.75;
      const slow = ctx.createBiquadFilter();
      slow.type = 'lowpass';
      slow.frequency.value = 14;
      const depth = ctx.createGain();
      depth.gain.value = 6;
      this.loop(rub, i * 0.3).connect(slow).connect(depth).connect(shake.gain);
      const side = ctx.createStereoPanner();
      side.pan.value = (i / (TONES.length - 1) - 0.5) * 1.2;
      level.connect(shake).connect(side).connect(mix);
      return level;
    });

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2600;
    band.Q.value = 0.5;
    this.hiss = ctx.createGain();
    this.hiss.gain.value = 0;
    this.loop(rub, 0).connect(band).connect(this.hiss).connect(mix);
  }

  private noise(seconds: number, channels: number, shape: (f: number) => number): AudioBuffer {
    const { ctx } = this;
    const buffer = ctx.createBuffer(channels, ctx.sampleRate * seconds, ctx.sampleRate);
    for (let c = 0; c < channels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * shape(i / data.length);
    }
    return buffer;
  }

  private loop(buffer: AudioBuffer, from: number): AudioBufferSourceNode {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.start(0, from);
    return source;
  }

  /** 구역마다 흐르는 양에 맞춰 울린다 */
  sing(flows: readonly number[]): void {
    const now = this.ctx.currentTime;
    this.tones.forEach((tone, i) => tone.gain.setTargetAtTime(loudness(flows[i] ?? 0), now, 0.18));
    this.hiss.gain.setTargetAtTime(Math.min(0.16, flows.reduce((a, b) => a + b, 0) * 0.35), now, 0.08);
  }

  resume(): void { void this.ctx.resume(); }
  pause(): void { void this.ctx.suspend(); }
  close(): void { void this.ctx.close(); }
}
