import { describe, expect, it } from 'vitest';
import { gridPhotoSrc } from './photoSrc';

describe('gridPhotoSrc', () => {
  it('imageUrl512가 원본과 같으면 썸네일을 쓴다', () => {
    expect(gridPhotoSrc({ imageUrl: 'a.jpg', imageUrl512: 'a.jpg', thumbnailUrl: 'thumbs/a.jpg' })).toBe('thumbs/a.jpg');
  });
  it('작은 파일이 따로 있으면 그것을 쓴다', () => {
    expect(gridPhotoSrc({ imageUrl: 'a_1024.jpg', imageUrl512: 'a_512.jpg', thumbnailUrl: 'a_256.jpg' })).toBe('a_512.jpg');
  });
  it('썸네일이 없으면 원본', () => {
    expect(gridPhotoSrc({ imageUrl: 'a.jpg', imageUrl512: 'a.jpg', thumbnailUrl: null })).toBe('a.jpg');
  });
});
