/** 납품 세트 상태. REVIEWED는 예전 데이터에만 남아 있을 수 있다 */
export type DeliveryStatus = 'PENDING' | 'REVIEWED' | 'APPROVED' | 'REJECTED';

/** 내 납품 세트(래퍼 없음) — 목록·생성 응답 */
export interface DeliverySetResponse {
  id: number;
  token: string;
  title: string;
  clientName: string | null;
  /** DeliveryStatus 값. DB 기본값이 있지만 칸이 null을 허용한다 */
  status: string | null;
  expiresAt: string;
  createdAt: string;
  photoCount: number;
  likedCount: number;
  feedback: string | null;
  viewedAt: string | null;
  approvedAt: string | null;
  hasPassword: boolean;
}

export interface DeliveryCreateRequest {
  title: string;
  clientName?: string | null;
  photoIds?: number[];
  /** 1~90으로 맞춘다 */
  expiresInDays: number;
  /** 비우면 비밀번호 없음 */
  password?: string | null;
}

export interface DeliveryPhoto {
  id: number;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  title: string | null;
  liked: boolean;
  sortOrder: number;
}

/** 고객용 상세(공개 토큰 경로). 없으면 404, 만료 410, 비밀번호 틀림 401, 5회 실패 후 429 */
export interface DeliveryDetail {
  id: number;
  token: string;
  title: string;
  clientName: string | null;
  /** DeliveryStatus 값. DB 기본값이 있지만 칸이 null을 허용한다 */
  status: string | null;
  feedback: string | null;
  expiresAt: string;
  photos: DeliveryPhoto[];
}

/** 승인·반려 본문 — 비밀번호 세트면 password도 함께 보낸다. feedback은 2000자까지 */
export interface DeliveryActionRequest {
  likedPhotoIds?: number[];
  feedback?: string | null;
  password?: string | null;
}

export interface DeliverySelection {
  id: number;
  thumbnailUrl: string | null;
  imageUrl: string | null;
  title: string | null;
}
