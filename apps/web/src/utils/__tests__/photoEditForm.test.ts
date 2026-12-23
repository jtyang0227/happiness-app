import { describe, it, expect } from 'vitest';
import { formFromPhoto, formFromSale, formatPrice, toSale, validatePhotoEdit, toPhotoUpdate, EMPTY_PHOTO_EDIT_FORM } from '../photoEditForm';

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

  it('가격은 숫자만 남겨 쉼표를 넣고, 저장할 때 숫자로 돌린다', () => {
    expect(formatPrice('25만0000원')).toBe('250,000');
    expect(formatPrice('0')).toBe('');
    expect(formatPrice('12345678901')).toBe('123,456,789');
    const sale = { price: 250000, sold: true, size: '50×70cm' };
    expect(toSale(formFromSale(sale))).toEqual(sale);
    expect(toSale({ price: '', sold: false, size: '  ' })).toEqual({ price: null, sold: false, size: null });
  });
});
