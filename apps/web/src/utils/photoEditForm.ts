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
