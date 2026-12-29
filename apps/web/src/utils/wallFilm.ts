/**
 * 벽을 찍는 카메라 — 엔진 캔버스를 프레임마다 옮겨 그려 영상 파일 하나로 만든다.
 * 이 기기 안에서만 만들고 어디로도 보내지 않는다. 휴대폰은 mp4, mp4를 못 만드는 브라우저는 webm.
 */
// H.264부터 고른다. 'video/mp4'라고만 하면 AAC 소리를 못 담는 브라우저(리눅스 크로미움)는 VP9를 담아, 열리지 않는 곳이 많다
const TYPES = [
  'video/mp4;codecs=avc1.64002A,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1.64002A,opus', 'video/mp4;codecs=avc1.42E01F,opus', 'video/mp4',
  'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
];

function filmType(): string {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return '';
  return TYPES.find(t => MediaRecorder.isTypeSupported(t)) || '';
}

export const canFilm = () => Boolean(filmType());

/** 세로 화면은 9:16, 가로 화면은 16:9. fine = 큰 화면이고 mp4면 1080p, 아니면 720p */
export function filmSize(width: number, height: number, mp4: boolean): [number, number] {
  const short = mp4 && Math.min(width, height) >= 900 ? 1080 : 720;
  const long = short * 16 / 9;
  return width < height ? [short, long] : [long, short];
}

/** 벽에서 영상에 담을 자리(가운데를 꽉 차게) */
export function filmCrop(width: number, height: number, [w, h]: [number, number]): [number, number, number, number] {
  const k = Math.min(width / w, height / h);
  return [(width - w * k) / 2, (height - h * k) / 2, w * k, h * k];
}

const two = (n: number) => String(n).padStart(2, '0');

export class WallCamera {
  private readonly type = filmType();
  private readonly paper = document.createElement('canvas');
  private readonly pen: CanvasRenderingContext2D;
  private readonly parts: Blob[] = [];
  private recorder: MediaRecorder | null = null;

  constructor(private readonly wall: HTMLCanvasElement) {
    [this.paper.width, this.paper.height] = filmSize(wall.width, wall.height, this.type.startsWith('video/mp4'));
    this.pen = this.paper.getContext('2d', { alpha: false })!;
    this.pen.imageSmoothingQuality = 'high';
  }

  /** 엔진이 이 프레임을 다 그린 바로 뒤에 옮긴다 — 화면에 나간 다음에는 엔진 캔버스가 비어 있다 */
  shoot() {
    queueMicrotask(() => {
      const { wall, paper } = this;
      this.pen.drawImage(wall, ...filmCrop(wall.width, wall.height, [paper.width, paper.height]), 0, 0, paper.width, paper.height);
    });
  }

  start(sound?: MediaStream) {
    const stream = this.paper.captureStream(30);
    sound?.getAudioTracks().forEach(track => stream.addTrack(track));
    const recorder = new MediaRecorder(stream, {
      mimeType: this.type, videoBitsPerSecond: this.paper.width * this.paper.height > 1e6 ? 14e6 : 8e6, audioBitsPerSecond: 160e3,
    });
    recorder.ondataavailable = (e) => { if (e.data.size) this.parts.push(e.data); };
    recorder.start();
    this.recorder = recorder;
  }

  /** 다 찍었다. 이름은 "happiness-작품-날짜" */
  stop(piece: string): Promise<File> {
    const recorder = this.recorder!;
    return new Promise((go, no) => {
      recorder.onerror = () => no(new Error('film'));
      recorder.onstop = () => {
        const type = (recorder.mimeType || this.type).split(';')[0];
        const now = new Date();
        const day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
        if (this.parts.length) go(new File(this.parts, `happiness-${piece}-${day}.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type }));
        else no(new Error('empty'));
      };
      recorder.stop();
    });
  }

  close() {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.paper.width = 0;
  }
}
