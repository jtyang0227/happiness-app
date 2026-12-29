import type { WallPiece } from './wallPieces';

/**
 * 사진 벽의 소리 — apps/wall/scripts/sound.gd와 같은 법으로 섞는다. 값을 바꾸면 두 곳을 같이 바꾼다(wallSound.test.ts가 견준다).
 * 낮은 울림이 늘 깔리고, 손을 따라 나는 소리는 작품마다 다르다. 손이 있는 쪽에서 더 크게 난다. 현은 뜯은 줄마다 제 음이 난다.
 * 보는 사람이 켰을 때만 받는다(작품마다 약 300KB). 파일은 apps/wall/tools/pack_sounds.sh가 만든다.
 */
export const SOUND_BASE = '/wall/v6/sounds';

/** 한 번 나는 순간: 가만히 있던 사진에 손이 닿을 때, 다음 사진이 번지기 시작할 때, 다 바뀌었을 때, 사진이 또렷해질 때 */
export type Moment = 'wake' | 'begin' | 'open' | 'calm';

/** rub = 손을 따라 나는 소리(loud 손이 가장 빠를 때 크기, slow·fast 느릴 때와 빠를 때의 높이), bed = 사진이 멈추면 사라지는 바탕 소리 */
type Voice = { rub: string; loud: number; slow: number; fast: number; wake?: string; begin?: string; open: string; bed?: string };
export const VOICES: Record<WallPiece, Voice> = {
  prints: { rub: 'paper', loud: 0.55, slow: 0.88, fast: 1.12, begin: 'whirl', open: 'open-prints' },
  blocks: { rub: 'wood', loud: 0.5, slow: 0.92, fast: 1.1, begin: 'tumble', open: 'open-blocks' },
  kaleido: { rub: 'beads', loud: 0.42, slow: 0.9, fast: 1.12, begin: 'spin', open: 'open-kaleido' },
  sand: { rub: 'sand', loud: 0.55, slow: 0.8, fast: 1.15, open: 'open' },
  pond: { rub: 'water', loud: 0.55, slow: 0.86, fast: 1.08, begin: 'drop', open: 'open-pond' },
  silk: { rub: 'silk', loud: 0.5, slow: 0.9, fast: 1.12, begin: 'turn', open: 'open-silk' },
  pane: { rub: 'wipe', loud: 0.5, slow: 0.88, fast: 1.14, begin: 'pour', open: 'open-pane', bed: 'rain' },
  scales: { rub: 'scales', loud: 0.5, slow: 0.92, fast: 1.1, begin: 'flip', open: 'open-scales' },
  ink: { rub: 'brush', loud: 0.55, slow: 0.86, fast: 1.1, begin: 'blot', open: 'open-ink' },
  strings: { rub: 'strings', loud: 0.3, slow: 1, fast: 1, begin: 'strum', open: 'open-strings' },
  oil: { rub: 'knife', loud: 0.55, slow: 0.84, fast: 1.08, begin: 'scrape', open: 'open-oil' },
  wings: { rub: 'flutter', loud: 0.55, slow: 0.9, fast: 1.12, begin: 'swarm', open: 'open-wings' },
  darkroom: { rub: 'tray', loud: 0.55, slow: 0.88, fast: 1.08, wake: 'switch', begin: 'develop', open: 'open-dark', bed: 'sink' },
};
/** 되풀이하는 소리의 한 바퀴(초). 파일은 앞뒤로 WRAP만큼 더 감겨 있어 가운데만 되풀이하면 이음매가 없다 */
export const LOOPS: Record<string, number> = {
  low: 24, rain: 13, sink: 12, sand: 5, water: 9, silk: 9, wipe: 9, scales: 9, brush: 9, strings: 9, knife: 9, flutter: 9, tray: 9, paper: 9, wood: 9, beads: 9,
};
const WRAP = 0.1;
export const LOUD: Record<Moment, number> = { wake: 0.4, begin: 0.45, open: 0.35, calm: 0.22 };
const VOLUME = 0.7;
/** 끝에서 누르는 장치가 작은 소리를 1.7dB 키우므로 그만큼 미리 낮춘다 */
const TRIM = 0.82;

/** 현의 음 — 옥타브마다 하나씩 녹음해 두고 그 사이는 빠르기를 바꿔 낸다. 아무렇게나 훑어도 어울리는 다섯 음만 쓴다 */
export const STRINGS = ['string-0', 'string-1', 'string-2', 'string-3'];
const SCALE = [0, 2, 4, 7, 9];
const NOTES = 18;
const PLACES = 5;
const MOST = 20;
/** 음과 음 사이(초). 아무리 빨리 훑어도 한꺼번에 쏟아지지 않는다 */
const APART = 0.028;

const within = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** 벽의 가로 자리(0~1)에 있는 줄 → 가장 가까운 녹음과 빠르기 */
export function noteAt(x: number): { near: number; rate: number } {
  const step = within(Math.floor(x * NOTES), 0, NOTES - 1);
  const half = SCALE[step % SCALE.length] + 12 * Math.floor(step / SCALE.length);
  const near = within(Math.round((half - 1) / 12), 0, STRINGS.length - 1);
  return { near, rate: 2 ** (half / 12 - near) };
}

/** 이 작품에 필요한 소리들 */
export function soundsOf(piece: WallPiece): string[] {
  const { rub, wake, begin, open, bed } = VOICES[piece];
  return ['low', 'calm', rub, open, ...[wake, begin, bed].filter((name): name is string => !!name), ...(piece === 'strings' ? STRINGS : [])];
}

type Loop = { source: AudioBufferSourceNode; gain: GainNode; goal: number };

/** 아이폰은 무음으로 해 두면 웹에서 만든 소리도 막는다 — 소리 단추를 켜 둔 동안만 음악처럼 다루게 한다(iOS 17부터) */
const treatAs = (type: 'playback' | 'auto') => {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  if (audioSession) audioSession.type = type;
};

/** 전화가 오거나 다른 앱이 소리를 내면 기기가 벽의 소리를 끊고, 저절로 이어 주지 않을 때가 있다. 화면을 누르면 다시 켠다 */
const TOUCHES = ['touchend', 'click'];

/** 누른 순간에 만들어야 브라우저가 소리를 내 준다 */
export class WallSound {
  private readonly ctx = new AudioContext();
  private readonly out: GainNode;
  private readonly guard: DynamicsCompressorNode;
  private line?: MediaStreamAudioDestinationNode;
  private readonly hand: StereoPannerNode;
  private readonly places: StereoPannerNode[] = [];
  private readonly files = new Map<string, Promise<AudioBuffer | null>>();
  private readonly ready = new Map<string, AudioBuffer>();
  private readonly once = new Map<Moment, AudioBufferSourceNode>();
  private readonly voices: AudioBufferSourceNode[] = [];
  private readonly queue: [number, number][] = [];
  private free = 0;
  private then = 0;
  private piece: WallPiece | null = null;
  private low: Loop | null = null;
  private rub: Loop | null = null;
  private bed: Loop | null = null;
  private asleep = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    const { ctx } = this;
    // 여러 소리가 겹쳐도 찢어지지 않게 끝에서만 눌러 준다
    this.guard = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.15 });
    this.guard.connect(ctx.destination);
    this.out = new GainNode(ctx, { gain: 0 });
    this.out.connect(this.guard);
    this.hand = this.pan(0);
    for (let i = 0; i < PLACES; i += 1) this.places.push(this.pan((i / (PLACES - 1) * 2 - 1) * 0.7));
    this.fade(TRIM, 0.35);
    treatAs('playback');
    TOUCHES.forEach(type => window.addEventListener(type, this.wake, true));
    this.start();
  }

  /** 기기가 아직 허락하지 않으면 조용히 두고, 다음에 화면을 누를 때 또 해 본다 */
  private start() { this.ctx.resume().catch(() => {}); }

  private readonly wake = () => { if (!this.asleep && this.ctx.state !== 'running') this.start(); };

  /** 지금 나는 소리를 영상에 함께 담을 줄기 */
  tap(): MediaStream {
    if (!this.line) this.guard.connect(this.line = new MediaStreamAudioDestinationNode(this.ctx));
    return this.line.stream;
  }

  /** 가운데에 있을 때 좌우에 그대로 들리도록 √2를 곱한다(브라우저는 가운데를 3dB 낮춘다) */
  private pan(where: number) {
    const p = new StereoPannerNode(this.ctx, { pan: where });
    p.connect(new GainNode(this.ctx, { gain: Math.SQRT2 })).connect(this.out);
    return p;
  }

  private fade(to: number, slowly: number) {
    this.out.gain.setTargetAtTime(to, this.ctx.currentTime, slowly);
  }

  private load(name: string): Promise<AudioBuffer | null> {
    const had = this.files.get(name);
    if (had) return had;
    const file = fetch(`${SOUND_BASE}/${name}.mp3`)
      .then((res) => { if (!res.ok) throw new Error(name); return res.arrayBuffer(); })
      .then((data) => this.ctx.decodeAudioData(data))
      .then((buffer) => { if (this.files.has(name)) this.ready.set(name, buffer); return buffer; })
      .catch(() => { this.files.delete(name); return null; });
    this.files.set(name, file);
    return file;
  }

  private async loop(name: string, into: AudioNode): Promise<Loop | null> {
    const buffer = await this.load(name);
    if (!buffer || this.ctx.state === 'closed') return null;
    const source = new AudioBufferSourceNode(this.ctx, { buffer, loop: true, loopStart: WRAP, loopEnd: WRAP + LOOPS[name] });
    const gain = new GainNode(this.ctx, { gain: 0 });
    source.connect(gain).connect(into);
    source.start(0, WRAP);
    return { source, gain, goal: 0 };
  }

  /** 되풀이하는 소리의 크기를 천천히 옮긴다. 거의 그대로면 건드리지 않는다 */
  private turn(loop: Loop | null, goal: number, rate: number) {
    if (!loop || Math.abs(goal - loop.goal) < 0.003) return;
    loop.goal = goal;
    loop.gain.gain.setTargetAtTime(goal, this.ctx.currentTime, 1 / rate);
  }

  private end(loop: Loop | null, slowly: number) {
    if (!loop) return;
    loop.gain.gain.setTargetAtTime(0, this.ctx.currentTime, slowly);
    loop.source.stop(this.ctx.currentTime + slowly * 6);
  }

  /** 어느 작품이 걸렸나 — 그 작품의 소리만 받아 둔다 */
  hang(piece: WallPiece) {
    if (piece === this.piece) return;
    this.piece = piece;
    const need = new Set(soundsOf(piece));
    for (const name of this.files.keys()) if (!need.has(name)) { this.files.delete(name); this.ready.delete(name); }
    need.forEach((name) => { void this.load(name); });
    this.end(this.rub, 0.1);
    this.end(this.bed, 0.6);
    this.rub = null;
    this.bed = null;
    this.queue.length = 0;
    const { rub, bed } = VOICES[piece];
    const mine = (put: (loop: Loop) => void) => (loop: Loop | null) => {
      if (!loop) return;
      if (this.piece === piece) put(loop); else loop.source.stop();
    };
    void this.loop(rub, this.hand).then(mine((loop) => { this.rub = loop; }));
    if (bed) void this.loop(bed, this.out).then(mine((loop) => { this.bed = loop; }));
    if (!this.low) void this.loop('low', this.out).then((loop) => { this.low = loop; this.turn(loop, VOLUME * 0.32, 0.8); });
  }

  /** 엔진이 매 프레임 부른다. energy = 손이 휘젓는 정도, where = 가장 빠른 손의 자리(왼쪽 0, 오른쪽 1), still = 사진이 멈춘 정도 */
  hear(energy: number, where: number, still: number) {
    if (!this.piece || this.asleep) return;
    const now = this.ctx.currentTime;
    const { loud, slow, fast } = VOICES[this.piece];
    this.turn(this.rub, VOLUME * energy * loud, 10);
    if (this.rub && slow !== fast) this.rub.source.playbackRate.setTargetAtTime(slow + (fast - slow) * energy, now, 0.02);
    this.turn(this.bed, VOLUME * (1 - still) * 0.6, 1.6);
    const pan = within(where * 2 - 1, -1, 1) * 0.55;
    if (Math.abs(pan - this.hand.pan.value) > 0.01) this.hand.pan.setTargetAtTime(pan, now, 0.25);
    while (this.queue.length && this.free <= now) {
      this.free = Math.max(this.free, this.then) + APART;
      this.play(...this.queue.shift()!);
    }
    this.then = now;
  }

  /** 울린 줄: 벽의 가로 자리(0~1), 세기(0~1). 밀리면 오래된 것부터 버린다(소리가 손보다 늦게 따라오지 않게) */
  pluck(x: number, hard: number) {
    this.queue.push([x, hard]);
    if (this.queue.length > 6) this.queue.shift();
  }

  private play(x: number, hard: number) {
    const { near, rate } = noteAt(x);
    const buffer = this.ready.get(STRINGS[near]);
    if (!buffer) return;
    const source = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: rate });
    // 높은 음은 귀에 더 크게 들린다
    const gain = VOLUME * (0.06 + 0.24 * hard) * (1.15 - 0.45 * x) * (0.85 + 0.15 * Math.random());
    source.connect(new GainNode(this.ctx, { gain })).connect(this.places[within(Math.round(x * (PLACES - 1)), 0, PLACES - 1)]);
    source.start();
    this.voices.push(source);
    source.onended = () => { const i = this.voices.indexOf(source); if (i >= 0) this.voices.splice(i, 1); };
    if (this.voices.length > MOST) this.voices.shift()!.stop();
  }

  /** 한 번 나는 소리. 같은 순간의 앞 소리는 끊는다 */
  ring(moment: Moment) {
    if (!this.piece || this.asleep) return;
    const name = moment === 'calm' ? 'calm' : VOICES[this.piece][moment];
    const buffer = name && this.ready.get(name);
    if (!buffer) return;
    this.once.get(moment)?.stop();
    const source = new AudioBufferSourceNode(this.ctx, { buffer });
    source.connect(new GainNode(this.ctx, { gain: VOLUME * LOUD[moment] })).connect(this.out);
    source.start();
    this.once.set(moment, source);
  }

  /** 벽이 쉬는 동안(화면 밖, 사진 창에 가림, 다른 탭) 소리도 쉰다 */
  rest(yes: boolean) {
    if (yes === this.asleep || this.ctx.state === 'closed') return;
    this.asleep = yes;
    clearTimeout(this.timer);
    this.fade(yes ? 0 : TRIM, yes ? 0.06 : 0.35);
    if (yes) this.timer = setTimeout(() => { void this.ctx.suspend(); }, 400);
    else this.start();
  }

  close() {
    this.asleep = true;
    clearTimeout(this.timer);
    this.fade(0, 0.06);
    treatAs('auto');
    TOUCHES.forEach(type => window.removeEventListener(type, this.wake, true));
    setTimeout(() => { void this.ctx.close(); }, 400);
  }
}
