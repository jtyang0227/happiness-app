import { describe, it, expect } from 'vitest';
import { titleFromFilename, nearestRatio, screenFiles, runPool, MAX_FILES, readExifDate } from '../quickUpload';

/** 최소 JPEG(SOI + APP1 Exif). tags: [태그, 값 오프셋을 가리킬 ASCII 또는 하위 IFD] */
function jpegWithExif(le: boolean, useOriginal: boolean, date: string): ArrayBuffer {
  const t: number[] = [];
  const w16 = (n: number) => (le ? t.push(n & 255, n >> 8) : t.push(n >> 8, n & 255));
  const w32 = (n: number) => (le ? t.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24) : t.push(n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255));
  t.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d])); w16(42); w32(8);
  // IFD0 @8: 엔트리 1개(12바이트) + 다음 IFD 0 → 26에서 끝
  w16(1);
  if (useOriginal) { w16(0x8769); w16(4); w32(1); w32(26); } else { w16(0x0132); w16(2); w32(20); w32(26); }
  w32(0);
  if (useOriginal) { w16(1); w16(0x9003); w16(2); w32(20); w32(44); w32(0); } // Exif IFD @26 → 44
  for (const c of date + '\0') t.push(c.charCodeAt(0));
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...t];
  const len = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...app1, 0xff, 0xda]).buffer;
}

const f = (name: string, type: string, size = 1000) => ({ name, type, size }) as File;

describe('quickUpload', () => {
  it('파일 이름에서 뜻 없는 카메라 이름은 비운다', () => {
    expect(titleFromFilename('IMG_1234.JPG')).toBe('');
    expect(titleFromFilename('KakaoTalk_20261201_123456789.jpg')).toBe('');
    expect(titleFromFilename('DSC01234.jpeg')).toBe('');
    expect(titleFromFilename('봄_웨딩_스냅_03.jpg')).toBe('봄 웨딩 스냅');
    expect(titleFromFilename('seoul-night-2026.png')).toBe('seoul night');
    expect(titleFromFilename('portrait.jpg')).toBe('portrait');
    expect(titleFromFilename('P1010123.JPG')).toBe('');
  });

  it('비율은 서버와 같은 판정', () => {
    expect(nearestRatio(3000, 2000)).toBe('3:2');
    expect(nearestRatio(1080, 1920)).toBe('9:16');
    expect(nearestRatio(1000, 1000)).toBe('1:1');
    expect(nearestRatio(0, 10)).toBe('1:1');
  });

  it('형식·크기·HEIC·장 수를 거른다', () => {
    const r = screenFiles([f('a.jpg', 'image/jpeg'), f('b.heic', ''), f('c.pdf', 'application/pdf'), f('d.png', 'image/png', 60 * 1024 * 1024)], 0);
    expect(r.ok.map(x => x.name)).toEqual(['a.jpg']);
    expect(r.rejected).toHaveLength(3);
    const many = screenFiles([f('x.jpg', 'image/jpeg'), f('y.jpg', 'image/jpeg')], MAX_FILES - 1);
    expect(many.ok).toHaveLength(1);
    expect(many.rejected[0]).toContain(`${MAX_FILES}장`);
  });

  it('동시에 limit개까지만 돈다', async () => {
    let active = 0; let peak = 0; const done: number[] = [];
    await runPool([1, 2, 3, 4, 5], 2, async (n) => {
      active++; peak = Math.max(peak, active);
      await new Promise(r => setTimeout(r, 5));
      done.push(n); active--;
    });
    expect(peak).toBe(2);
    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it('EXIF 찍은 날짜를 읽는다(큰·작은 엔디언, DateTime 대체)', () => {
    expect(readExifDate(jpegWithExif(false, true, '2025:10:03 14:22:01'))).toBe('2025.10.03');
    expect(readExifDate(jpegWithExif(true, true, '2024:01:31 09:00:00'))).toBe('2024.01.31');
    expect(readExifDate(jpegWithExif(true, false, '2023:07:15 18:30:00'))).toBe('2023.07.15');
  });

  it('EXIF가 없거나 이상하면 null', () => {
    expect(readExifDate(new Uint8Array([0xff, 0xd8, 0xff, 0xda]).buffer)).toBeNull();
    expect(readExifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBeNull();
    expect(readExifDate(jpegWithExif(false, true, '0000:00:00 00:00:00'))).toBeNull();
    expect(readExifDate(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00]).buffer)).toBeNull();
  });
});
