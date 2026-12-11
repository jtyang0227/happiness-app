import sharp from 'sharp';
import { analyzeColors, ColorResult } from './color-analysis.js';
import { detectImageType } from '../storage/storage.service.js';
import { MAX_INPUT_PIXELS } from '../common/image-limits.js';

/**
 * 쉬운 사진 등록(`POST /photos/quick`)용 순수 함수 — PLANNING_easy-photo-upload.md P0.
 * 요청 한 번에 본 이미지(긴 변 2048)·썸네일(512)·색 분석을 만든다. 예전 웹 경로는 업로드·썸네일·등록 3번 + 색 분석 없음.
 */

export const QUICK_MAX_BYTES = 20 * 1024 * 1024;
const MAIN_EDGE = 2048;
const THUMB_EDGE = 512;

/** 등록 화면·서버가 쓰는 비율 목록(가로 → 세로 순) */
export const RATIOS = ['16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'] as const;

export class QuickUploadError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** 가로·세로에서 가장 가까운 비율(로그 비 차이 기준 — 가로·세로가 대칭으로 판정된다) */
export function nearestRatio(width: number, height: number): string {
  if (!(width > 0) || !(height > 0)) return '1:1';
  const target = Math.log(width / height);
  let best: string = '1:1';
  let bestDiff = Infinity;
  for (const r of RATIOS) {
    const [w, h] = r.split(':').map(Number);
    const d = Math.abs(Math.log(w / h) - target);
    if (d < bestDiff - 1e-9) { best = r; bestDiff = d; }
  }
  return best;
}

/** 제목이 비었을 때 — "2026.12.02 사진" (벽시계 날짜를 받는다) */
export function fallbackTitle(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}.${p(date.getUTCMonth() + 1)}.${p(date.getUTCDate())} 사진`;
}

export interface QuickMeta {
  title: string | null; description: string | null; genre: string | null; colorMood: string | null; imageRatio: string | null;
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t.slice(0, max);
};

/** `meta` 파트(JSON 문자열) → 검사·자르기. 모르는 키는 버리고, 형식이 틀린 비율은 무시(서버가 계산) */
export function parseQuickMeta(raw: unknown): QuickMeta {
  let o: Record<string, unknown> = {};
  if (typeof raw === 'string' && raw.trim() !== '') {
    try {
      const v = JSON.parse(raw);
      if (v && typeof v === 'object' && !Array.isArray(v)) o = v as Record<string, unknown>;
      else throw new Error();
    } catch {
      throw new QuickUploadError(400, '사진 정보 형식이 올바르지 않습니다.');
    }
  }
  const ratio = text(o.imageRatio, 10);
  return {
    title: text(o.title, 255),
    description: text(o.description, 3000),
    genre: text(o.genre, 20),
    colorMood: text(o.colorMood, 30),
    imageRatio: ratio && (RATIOS as readonly string[]).includes(ratio) ? ratio : null,
  };
}

export interface QuickPrep extends ColorResult {
  main: Buffer; thumb: Buffer; ext: 'jpg' | 'png'; contentType: string; width: number; height: number;
}

/**
 * 파일 검사(크기·매직 바이트) → EXIF 방향대로 돌림 → 본 이미지·썸네일·색 분석.
 * PNG는 투명도를 지키려 PNG로, 나머지(JPEG·WebP·GIF 첫 프레임)는 JPEG. EXIF 등 메타데이터는 결과에 남기지 않는다(sharp 기본).
 */
export async function prepareQuick(buffer: Buffer): Promise<QuickPrep> {
  if (!buffer || buffer.length === 0) throw new QuickUploadError(400, '파일이 비어있습니다.');
  if (buffer.length > QUICK_MAX_BYTES) throw new QuickUploadError(400, '파일 크기는 20MB를 초과할 수 없습니다.');
  const type = detectImageType(buffer);
  if (!type) throw new QuickUploadError(400, '이미지 파일이 아닙니다. (JPEG, PNG, WebP, GIF만 허용)');
  const png = type === 'image/png';
  try {
    const base = () => sharp(buffer, { animated: false, limitInputPixels: MAX_INPUT_PIXELS }).rotate();
    const { data: mainBuf, info } = await (png
      ? base().resize({ width: MAIN_EDGE, height: MAIN_EDGE, fit: 'inside', withoutEnlargement: true }).png()
      : base().resize({ width: MAIN_EDGE, height: MAIN_EDGE, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 })
    ).toBuffer({ resolveWithObject: true });
    const thumb = await (png
      ? base().resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: 'inside', withoutEnlargement: true }).png()
      : base().resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 82 })
    ).toBuffer();
    const raw = await base().resize({ width: 256, height: 256, fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const color = analyzeColors(new Uint8Array(raw.data), raw.info.width, raw.info.height);
    return { main: mainBuf, thumb, ext: png ? 'png' : 'jpg', contentType: png ? 'image/png' : 'image/jpeg', width: info.width, height: info.height, ...color };
  } catch (e) {
    // sharp는 화소 상한을 넘으면 "Input image exceeds pixel limit"을 던진다 — 사용자에게는 이유를 알려 준다.
    if (/pixel limit/i.test(String((e as Error)?.message))) throw new QuickUploadError(400, '사진 해상도가 너무 큽니다. (1억 2천만 화소 이하만 가능)');
    throw new QuickUploadError(400, '이미지를 읽을 수 없습니다.');
  }
}
