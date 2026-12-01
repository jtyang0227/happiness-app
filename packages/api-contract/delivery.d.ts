import type { LocalDateTime } from './envelope';

export type DeliveryStatus = 'PENDING' | 'REVIEWED' | 'APPROVED' | 'REJECTED';

/** DeliverySetController — 납품 세트(작가 목록·생성 응답, 래퍼 없음) */
export interface DeliverySetResponse {
  id: number;
  token: string;
  title: string;
  clientName: string | null;
  status: DeliveryStatus | string | null;
  expiresAt: LocalDateTime | null;
  createdAt: LocalDateTime | null;
  photoCount: number;
  likedCount: number;
  feedback: string | null;
  viewedAt: LocalDateTime | null;
  approvedAt: LocalDateTime | null;
  hasPassword: boolean;
}

export interface DeliveryCreateRequest {
  title: string;
  clientName?: string | null;
  photoIds?: number[];
  /** 1~90일로 잘림 */
  expiresInDays: number;
  /** 비우면 비밀번호 없음 */
  password?: string | null;
}

/** 고객용 토큰 상세(공개, 비밀번호 세트는 POST /delivery/{token} 본문 password) */
export interface DeliveryDetailResponse {
  id: number;
  token: string;
  title: string;
  clientName: string | null;
  status: DeliveryStatus | string | null;
  feedback: string | null;
  expiresAt: LocalDateTime | null;
  photos: { id: number; imageUrl: string | null; thumbnailUrl: string | null; title: string | null; liked: boolean; sortOrder: number | null }[];
}

/** 승인·반려 — 비밀번호 세트면 password 필수, feedback 2000자 */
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
