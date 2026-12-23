import type { PhotoSale } from '@happiness/api-contract';

/**
 * 사진 정보 수정(/photo/:id/edit) 폼 ↔ PUT /photos/:id 본문.
 * 이미지는 다시 올리지 않는다 — 서버 update는 imageUrl·thumbnailUrl을 받지 않으므로 보내지도 않는다.
 */
export interface PhotoEditForm {
  title: string;
  description: string;
  colorMood: string;
  imageRatio: string;
  gridColSpan: number;
  genre: string;
  panType: string;
}

export const EMPTY_PHOTO_EDIT_FORM: PhotoEditForm = {
  title: '', description: '', colorMood: '', imageRatio: '4:3', gridColSpan: 6, genre: '', panType: '',
};

export function formFromPhoto(photo: any): PhotoEditForm {
  return {
    title: photo?.title || '',
    description: photo?.description || '',
    colorMood: photo?.colorMood || '',
    imageRatio: photo?.imageRatio || '4:3',
    gridColSpan: photo?.gridColSpan || 6,
    genre: photo?.genre || '',
    panType: photo?.panType || '',
  };
}

/** 저장 전 검사 — 오류 문구 또는 null */
export function validatePhotoEdit(form: PhotoEditForm): string | null {
  return form.title.trim() ? null : '제목을 입력하세요.';
}

export function toPhotoUpdate(form: PhotoEditForm) {
  return {
    title: form.title.trim(),
    description: form.description.trim() || null,
    colorMood: form.colorMood || null,
    imageRatio: form.imageRatio || null,
    gridColSpan: form.gridColSpan,
    genre: form.genre || null,
    panType: form.panType || null,
  };
}

/** 판매 정보 칸 — 가격은 세 자리 쉼표를 넣은 글자 */
export interface PhotoSaleForm {
  price: string;
  sold: boolean;
  size: string;
}

/** 숫자만 남겨 쉼표를 넣는다(9자리까지, 0은 빈 칸) */
export function formatPrice(text: string): string {
  const n = Number(text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9));
  return n ? n.toLocaleString('ko-KR') : '';
}

export function formFromSale(sale: PhotoSale): PhotoSaleForm {
  return { price: formatPrice(String(sale.price ?? '')), sold: sale.sold, size: sale.size ?? '' };
}

export function toSale(form: PhotoSaleForm): PhotoSale {
  return { price: Number(form.price.replace(/\D/g, '')) || null, sold: form.sold, size: form.size.trim() || null };
}
