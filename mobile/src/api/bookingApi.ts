import type { AvailabilitySettings, ChecklistUpdateRequest, PaymentUpdateRequest } from '@happiness/api-contract';
import { apiCall } from './typedApi';

/** 예약 API — 응답은 래퍼 없는 DTO. 경로·필드는 packages/api-contract/booking.d.ts (웹 bookingApi와 같은 계약) */
export const bookingApi = {
  getMyBookings: (status?: string) => apiCall('GET /booking', { query: status ? { status } : {} }),
  confirmBooking: (id: number) => apiCall('PUT /booking/{id}/confirm', { params: { id } }),
  rejectBooking: (id: number, reason?: string) => apiCall('PUT /booking/{id}/reject', { params: { id }, body: { reason } }),
  cancelBooking: (id: number) => apiCall('PUT /booking/{id}/cancel', { params: { id } }),

  getAvailabilitySettings: () => apiCall('GET /booking/availability-settings'),
  saveAvailabilitySettings: (data: AvailabilitySettings) => apiCall('PUT /booking/availability-settings', { body: data }),

  getBlockedDates: () => apiCall('GET /booking/blocked-dates'),
  addBlockedDate: (data: { date: string; reason?: string | null }) => apiCall('POST /booking/blocked-dates', { body: data }),
  deleteBlockedDate: (id: number) => apiCall('DELETE /booking/blocked-dates/{id}', { params: { id } }),

  /** 촬영 준비 체크리스트 + 납품 기한 (둘 다 덮어씀) */
  updateChecklist: (id: number, data: ChecklistUpdateRequest) => apiCall('PUT /booking/{id}/checklist', { params: { id }, body: data }),
  /** 계약금/잔금 수금 상태 (null 필드는 변경 없음) */
  updatePayment: (id: number, data: PaymentUpdateRequest) => apiCall('PUT /booking/{id}/payment', { params: { id }, body: data }),
};
