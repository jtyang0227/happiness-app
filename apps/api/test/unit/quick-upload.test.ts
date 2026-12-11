import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { QuickUploadError, fallbackTitle, nearestRatio, parseQuickMeta, prepareQuick } from '../../src/photo/quick-upload.js';

describe('쉬운 사진 등록 — 순수 함수', () => {
  it('가장 가까운 비율', () => {
    expect(nearestRatio(6000, 4000)).toBe('3:2');
    expect(nearestRatio(4000, 6000)).toBe('2:3');
    expect(nearestRatio(1920, 1080)).toBe('16:9');
    expect(nearestRatio(1000, 1010)).toBe('1:1');
    expect(nearestRatio(1080, 1350)).toBe('3:4'); // 4:5는 목록에 없음 → 3:4
    expect(nearestRatio(0, 10)).toBe('1:1');
  });
  it('빈 제목 대체', () => {
    expect(fallbackTitle(new Date(Date.UTC(2026, 11, 2, 23)))).toBe('2026.12.02 사진');
  });
  it('meta 검사 — 공백·모르는 비율은 null, 잘못된 JSON은 400', () => {
    expect(parseQuickMeta(undefined)).toEqual({ title: null, description: null, genre: null, colorMood: null, imageRatio: null });
    const m = parseQuickMeta(JSON.stringify({ title: '  노을 <b> ', imageRatio: '5:4', genre: 'LANDSCAPE', extra: 1 }));
    expect(m).toMatchObject({ title: '노을 <b>', imageRatio: null, genre: 'LANDSCAPE' });
    expect(() => parseQuickMeta('{bad')).toThrow(QuickUploadError);
    expect(() => parseQuickMeta('[1]')).toThrow(QuickUploadError);
  });
  it('이미지 처리 — 긴 변 2048·썸네일 512·EXIF 회전 반영·이미지 아닌 파일 400', async () => {
    // 3000x1000 JPEG, EXIF 방향 6(90도) → 실제로는 1000x3000 세로
    const src = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: '#3366aa' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const p = await prepareQuick(src);
    expect([p.width, p.height]).toEqual([683, 2048]);
    expect(nearestRatio(p.width, p.height)).toBe('9:16');
    const t = await sharp(p.thumb).metadata();
    expect(Math.max(t.width!, t.height!)).toBe(512);
    expect(p.ext).toBe('jpg');
    expect(p.colorPalette).toBeTruthy();
    const png = await sharp({ create: { width: 10, height: 10, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    expect((await prepareQuick(png)).ext).toBe('png');
    await expect(prepareQuick(Buffer.from('hello'))).rejects.toMatchObject({ status: 400 });
  });
  it('디코딩 폭탄 — 작은 PNG라도 1억 2천만 화소를 넘으면 400(서버 메모리 보호)', async () => {
    const bomb = await sharp({ create: { width: 12000, height: 11000, channels: 3, background: '#102030' } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(2 * 1024 * 1024);
    await expect(prepareQuick(bomb)).rejects.toBeInstanceOf(QuickUploadError);
    await expect(prepareQuick(bomb)).rejects.toThrow('해상도가 너무 큽니다');
  }, 30000);
});
