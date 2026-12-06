import { describe, it, expect } from 'vitest';
import { formFromPhoto, validatePhotoEdit, toPhotoUpdate, EMPTY_PHOTO_EDIT_FORM } from '../photoEditForm';

describe('photoEditForm', () => {
  it('사진 응답에서 폼 기본값을 채운다', () => {
    expect(formFromPhoto({ title: '노을', genre: 'LANDSCAPE' })).toEqual({ ...EMPTY_PHOTO_EDIT_FORM, title: '노을', genre: 'LANDSCAPE' });
    expect(formFromPhoto(null)).toEqual(EMPTY_PHOTO_EDIT_FORM);
  });

  it('제목이 비면 저장을 막는다', () => {
    expect(validatePhotoEdit({ ...EMPTY_PHOTO_EDIT_FORM, title: '   ' })).toBe('제목을 입력하세요.');
    expect(validatePhotoEdit({ ...EMPTY_PHOTO_EDIT_FORM, title: '노을' })).toBeNull();
  });

  it('수정 본문에는 이미지 주소가 없고, 빈 값은 null로 보낸다', () => {
    const body = toPhotoUpdate({ ...EMPTY_PHOTO_EDIT_FORM, title: ' 노을 ', description: '  ' });
    expect(body).not.toHaveProperty('imageUrl');
    expect(body).not.toHaveProperty('thumbnailUrl');
    expect(body).toEqual({ title: '노을', description: null, colorMood: null, imageRatio: '4:3', gridColSpan: 6, genre: null, panType: null });
  });
});
