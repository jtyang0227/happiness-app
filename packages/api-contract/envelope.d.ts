/**
 * 응답 래퍼 — 컨트롤러마다 모양이 다르다(PROJECT_MEMORY 6-1). 래퍼를 잘못 고르면 타입 오류가 나도록 셋을 분리한다.
 *
 * - ApiResponse  : 대부분의 컨트롤러. 실제 값은 `.data` (axios면 `res.data.data`)
 * - PhotoEnvelope: `/api/photos/**` 일부(PhotoController). `{ data, status: 'success' }`
 * - 래퍼 없음     : 예약·약속·모임 알림 수 등. DTO를 그대로 반환
 */

/** Spring LocalDateTime — 시간대 표시 없는 'YYYY-MM-DDTHH:mm:ss(.SSS)' */
export type LocalDateTime = string;
/** Spring LocalDate — 'YYYY-MM-DD' */
export type LocalDate = string;

interface ApiResponseBase {
  success: true;
  code: string;
  message: string;
  timestamp: LocalDateTime;
}

/**
 * Spring `ApiResponse` (@JsonInclude NON_NULL). data가 null이면 키 자체가 빠진다.
 * `ApiResponse` (인자 없음) = 값 없는 성공 응답.
 */
export type ApiResponse<T = void> = ApiResponseBase &
  ([T] extends [void] ? { data?: never } : null extends T ? { data?: Exclude<T, null> } : { data: T });

/** 실패 응답 (4xx·5xx 본문) */
export interface ApiErrorBody {
  success: false;
  code: string;
  message: string;
  timestamp: LocalDateTime;
}

/** PhotoController 래퍼. 목록에 `page`를 보내면 page/size/hasNext가 붙는다. */
export interface PhotoEnvelope<T> {
  data: T;
  status: 'success';
  message?: string;
}
/** PhotoController 값 없는 성공(삭제·좋아요·저장) — `{ message, status }` */
export interface PhotoMessage {
  message: string;
  status: 'success';
}
export interface PhotoPageEnvelope<T> extends PhotoEnvelope<T> {
  page?: number;
  size?: number;
  hasNext?: boolean | null;
}

/** `{ count: n }` — 읽지 않은 수·응답 대기 수 (래퍼 없음) */
export interface CountResponse {
  count: number;
}

/** 어드민 API PageResponse {content,page,size,totalElements,totalPages,last} */
export interface AdminPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}
