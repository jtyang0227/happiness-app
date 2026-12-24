import type { LocalDate, LocalDateTime } from './envelope';

export type BookingStatus = 'REQUESTED' | 'CONFIRMED' | 'REJECTED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'RECEIVED';

/** 핀 답장 초안 — 저장·발송 없음. body의 "[… 적어 주세요]"는 회원이 채울 칸 */
export interface ReplyDraft {
  /** 받는 메일 주소. 예약 손님이 메일을 안 적었으면 null */
  to: string | null;
  subject: string;
  body: string;
  /** 핀이 확인한 것 */
  facts: { label: string; text: string }[];
  /** 예약만 — 지금 초안의 종류와 고를 수 있는 종류. 문의는 null·[] */
  kind: ReplyDraftKind | null;
  kinds: { key: ReplyDraftKind; label: string }[];
}
export type ReplyDraftKind = 'CONFIRMED' | 'OTHER_DATE' | 'DECLINE';

/** Spring BookingResponse — 래퍼 없이 그대로 온다. 날짜 필드는 shootDate/shootTime (date/time 아님). */
export interface BookingResponse {
  id: number;
  memberId: number;
  shootDate: LocalDate | null;
  shootTime: string | null;
  shootType: string | null;
  clientName: string;
  clientPhone: string | null;
  clientEmail: string | null;
  memo: string | null;
  /** DB 컬럼이 nullable이라 string | null — 값은 BookingStatus */
  status: string | null;
  rejectReason: string | null;
  createdAt: LocalDateTime | null;
  confirmedAt: LocalDateTime | null;
  cancelledAt: LocalDateTime | null;
  /** `[{"id","text","checked"}]` JSON 문자열 */
  checklistJson: string | null;
  deliveryDeadline: LocalDate | null;
  depositStatus: string | null;
  depositAmount: number | null;
  depositReceivedAt: LocalDateTime | null;
  balanceStatus: string | null;
  balanceAmount: number | null;
  balanceReceivedAt: LocalDateTime | null;
}

/** 공개 예약 달력 GET /booking/{profileName}/availability */
export interface BookingCalendarResponse {
  availableDates: LocalDate[];
  bookedSlots: Record<LocalDate, string[]>;
  timeSlots: string[];
  bookingNote: string | null;
}

/** 가용 시간 설정. Lombok `isActive` → JSON 키는 `active` (isActive로 보내면 조용히 무시되어 false로 저장됐다). */
export interface AvailabilitySettings {
  weekdays: string | null;
  timeSlots: string | null;
  bufferHours: number;
  bookingNote: string | null;
  active: boolean;
}

export interface BlockedDateResponse {
  id: number;
  date: LocalDate;
  reason: string | null;
}

export interface ChecklistUpdateRequest {
  checklistJson: string | null;
  deliveryDeadline: LocalDate | null;
}

/** null = 변경 없음 */
export interface PaymentUpdateRequest {
  depositStatus?: PaymentStatus | null;
  depositAmount?: number | null;
  balanceStatus?: PaymentStatus | null;
  balanceAmount?: number | null;
}
