import type { WallPhoto } from './wallPhotos';

/**
 * 보는 사람이 고른 사진을 벽에 걸 사진으로 만든다. 이 창 안에만 있고 어디로도 보내지 않는다.
 * 벽을 꽉 채우면 너무 많이 잘리는 사진(PC 벽에 세로 사진 등)은 잘라 내지 않고, 남는 자리를 그 사진의 번진 색으로 채운다.
 */
export const MOST_MINE = 6;
const LONGEST = 1920;
/** 이보다 많이 잘려 나가면 사진을 통째로 보여 준다 */
const TOO_MUCH = 0.34;

const files = new Map<string, File>();
let made = 0;

/** 벽을 꽉 채우면 잘려 나가는 몫(0~1) */
export const cropLoss = (photo: number, wall: number) => 1 - Math.min(photo / wall, wall / photo);

function paper(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const pen = canvas.getContext('2d')!;
  pen.imageSmoothingQuality = 'high';
  return [canvas, pen];
}

/** 번진 색 — 아주 작게 줄였다가 두 배씩 키운다(캔버스 흐림 효과가 없는 브라우저에서도 같게) */
function haze(image: CanvasImageSource, w: number, h: number, width: number, height: number): HTMLCanvasElement {
  const k = Math.min(w / width, h / height);
  let [from, pen] = paper(24 * Math.max(1, width / height), 24 * Math.max(1, height / width));
  pen.drawImage(image, (w - width * k) / 2, (h - height * k) / 2, width * k, height * k, 0, 0, from.width, from.height);
  while (from.width * 2 < width) {
    const [to, next] = paper(from.width * 2, from.height * 2);
    next.drawImage(from, 0, 0, to.width, to.height);
    from = to;
  }
  return from;
}

/** 고른 파일 하나를 걸 사진으로. ratio = 벽의 가로÷세로. 열 수 없는 파일이면 null */
export async function toWallPhoto(file: File, ratio: number, key = `mine-${++made}`): Promise<WallPhoto | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    const whole = cropLoss(w / h, ratio) > TOO_MUCH;
    const shape = whole ? ratio : w / h;
    const long = whole ? LONGEST : Math.min(LONGEST, Math.max(w, h));
    const [canvas, pen] = paper(long * Math.min(1, shape), long / Math.max(1, shape));
    const { width, height } = canvas;
    pen.fillStyle = '#ffffff';
    pen.fillRect(0, 0, width, height);
    if (whole) {
      pen.drawImage(haze(image, w, h, width, height), 0, 0, width, height);
      pen.fillStyle = 'rgba(0, 0, 0, 0.42)';
      pen.fillRect(0, 0, width, height);
    }
    const k = Math.min(width / w, height / h);
    pen.drawImage(image, (width - w * k) / 2, (height - h * k) / 2, w * k, h * k);
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.93));
    canvas.width = 0;
    if (!blob) return null;
    files.set(key, file);
    return { key, src: URL.createObjectURL(blob), title: '내 사진', by: '', photo: null };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 건 뒤에 알리는 말 — 다 걸지 못했으면 까닭도 함께. tried = 열어 본 장수, good = 열린 장수, all = 이미 건 것까지 더한 장수 */
export function hungWords(tried: number, good: number, all: number): string {
  const why = good < tried ? ` ${tried - good}장은 열 수 없어서 뺐어요.` : all > MOST_MINE ? ` ${MOST_MINE}장까지 걸 수 있어요.` : '';
  return `내 사진을 걸었어요.${why} 이 화면에만 있고 서버에 올리지 않아요.`;
}

/** 벽 모양이 바뀌면(휴대폰 눕히기, 창 크기, 낮은 둘러보기 벽) 그 모양에 맞춰 다시 만든다 */
export async function refit(list: WallPhoto[], ratio: number): Promise<WallPhoto[]> {
  const again: WallPhoto[] = [];
  for (const photo of list) {
    const file = files.get(photo.key);
    again.push((file && await toWallPhoto(file, ratio, photo.key)) || photo);
  }
  return again;
}

/** 벽에서 내린 사진을 지운다. 넘어가는 동안은 화면에 남아 있을 수 있어 조금 뒤에 */
export function forget(list: WallPhoto[], keep: WallPhoto[] = []) {
  list.forEach(({ key, src }) => {
    if (!keep.some(p => p.key === key)) files.delete(key);
    setTimeout(() => URL.revokeObjectURL(src), 5000);
  });
}
