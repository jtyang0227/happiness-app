/**
 * 작업 노트 촬영 유형 — 웹 apps/web/src/constants/shootTypes.ts, API apps/api/src/series/series.service.ts의 SHOOT_TYPES와
 * value가 반드시 같아야 한다(작업 페이지 → 문의 폼 프리필).
 */
export const SHOOT_TYPES = [
  { value: '결혼식', label: '결혼식' },
  { value: '제품촬영', label: '제품 촬영' },
  { value: '인물/프로필', label: '인물 / 프로필' },
  { value: '풍경', label: '풍경 / 여행' },
  { value: '행사/이벤트', label: '행사 / 이벤트' },
  { value: '가족', label: '가족' },
  { value: '기타', label: '기타' },
];

/** 문의 유형 → 예약 페이지 촬영 유형 코드(웹 BOOKING_CODE_BY_SHOOT_TYPE와 같게). 없는 유형은 미리 고르지 않는다 */
export const BOOKING_CODE_BY_SHOOT_TYPE: Record<string, string> = {
  '결혼식': 'WEDDING',
  '인물/프로필': 'PROFILE',
  '제품촬영': 'COMMERCIAL',
};

export const shootTypeLabel = (value) =>
  SHOOT_TYPES.find(t => t.value === value)?.label || null;
