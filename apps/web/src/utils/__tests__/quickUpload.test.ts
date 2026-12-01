import { describe, it, expect } from 'vitest';
import { titleFromFilename, nearestRatio, screenFiles, runPool, MAX_FILES } from '../quickUpload';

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
});
