// 출사 뒤 사진·태그 정리(A안 "해피가 한 장씩 묻기") — DESIGN_PROMPT_outing-photo-credits.md

/** 표시 허락 — 대기 / 올려도 돼요 / 올리지 말아 주세요 */
export type PhotoConsent = 'PENDING' | 'OK' | 'NO';

/** 모임을 만든 사람 + 참여 확정 회원(만든 사람 먼저). instagramId는 앞 @ 없이, 없으면 null */
export interface CreditPerson {
  memberId: number;
  name: string;
  avatarUrl: string | null;
  instagramId: string | null;
}

/** 내가 올린 사진 한 장과 거기 표시한 사람 */
export interface CreditMyPhoto {
  photoId: number;
  imageUrl: string;
  people: { memberId: number; consent: PhotoConsent }[];
}

/** 남이 올린 사진에 내가 표시된 것 */
export interface CreditAboutMe {
  photoId: number;
  imageUrl: string;
  takenBy: CreditPerson;
  consent: PhotoConsent;
}

/** GET /gatherings/{id}/photo-credits — 래퍼 없음. 참여 확정 회원·만든 사람만(아니면 403) */
export interface PhotoCredits {
  gatheringId: number;
  title: string;
  status: string;
  /** 한국 시간 벽시계 'YYYY-MM-DDTHH:mm:ss' */
  startDateTime: string;
  participants: CreditPerson[];
  myPhotos: CreditMyPhoto[];
  aboutMe: CreditAboutMe[];
}

/** PUT …/photos/{photoId} — 사진 올린 사람만, 참여자 중 20명까지, 보낸 목록으로 바꾼다. 출사 진행 중·끝난 뒤만 */
export interface PhotoPeopleRequest {
  memberIds: number[];
}

/** PUT …/photos/{photoId}/consent — 표시된 본인만 */
export interface PhotoConsentRequest {
  consent: 'OK' | 'NO';
}
