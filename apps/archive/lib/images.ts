import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { putObject } from './storage';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

/** 매직 바이트로 실제 이미지 형식 확인. 확장자·Content-Type은 믿지 않는다. */
export function sniffImage(buf: Uint8Array): 'jpeg' | 'png' | 'webp' | 'gif' | 'avif' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'gif';
  const ascii = (a: number, b: number) => String.fromCharCode(...buf.slice(a, b));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp' && /avi[fs]/.test(ascii(8, 12))) return 'avif';
  return null;
}

export interface StoredImage {
  storagePath: string;
  width: number;
  height: number;
  blur: string;
}

/** 원본을 긴 변 2400px WebP로 저장하고 블러 미리보기(data URL)를 만든다. 메타데이터(EXIF·GPS)는 지운다. */
export async function storeImage(buf: Buffer, folder: string): Promise<StoredImage> {
  if (buf.length > MAX_UPLOAD_BYTES) throw new Error('이미지는 15MB 이하만 올릴 수 있습니다.');
  if (!sniffImage(buf)) throw new Error('JPEG·PNG·WebP·GIF·AVIF 이미지만 올릴 수 있습니다.');
  const base = sharp(buf, { failOn: 'error', limitInputPixels: 80_000_000 }).rotate();
  const out = await base
    .clone()
    .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const tiny = await base.clone().resize(16, 16, { fit: 'inside' }).webp({ quality: 40 }).toBuffer();
  const storagePath = `${folder.replace(/[^a-z0-9/-]/g, '')}/${randomUUID()}.webp`;
  await putObject(storagePath, out.data, 'image/webp');
  return {
    storagePath,
    width: out.info.width,
    height: out.info.height,
    blur: `data:image/webp;base64,${tiny.toString('base64')}`,
  };
}
