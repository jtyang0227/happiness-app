import type { AvailabilitySettings, ChecklistUpdateRequest, PaymentUpdateRequest } from '@happiness/api-contract';
import { apiCall } from '../api/typedApi';
import apiClient from '../api/apiClient';

/** 예약 API — 응답은 래퍼 없는 DTO(BookingResponse 등). 경로·필드는 packages/api-contract/booking.d.ts */
export const bookingApi = {
  getAvailability: (profileName: string, year?: number, month?: number) =>
    apiCall('GET /booking/{profileName}/availability', { params: { profileName }, query: { year, month } }),

  // 공개 예약 생성은 아직 계약 표 밖(요청 본문이 폼 그대로) — 다음 확장 때 옮긴다
  createBooking: (profileName, data) =>
    apiClient.post(`/booking/${profileName}`, data).then(r => r.data),

  getMyBookings: (status?: string) =>
    apiCall('GET /booking', { query: status ? { status } : {} }),

  confirmBooking: (id: number) =>
    apiCall('PUT /booking/{id}/confirm', { params: { id } }),

  rejectBooking: (id: number, reason?: string) =>
    apiCall('PUT /booking/{id}/reject', { params: { id }, body: { reason } }),

  cancelBooking: (id: number) =>
    apiCall('PUT /booking/{id}/cancel', { params: { id } }),

  getAvailabilitySettings: () =>
    apiCall('GET /booking/availability-settings'),

  saveAvailabilitySettings: (data: AvailabilitySettings) =>
    apiCall('PUT /booking/availability-settings', { body: data }),

  addBlockedDate: (data: { date: string; reason?: string | null }) =>
    apiCall('POST /booking/blocked-dates', { body: data }),

  deleteBlockedDate: (id: number) =>
    apiCall('DELETE /booking/blocked-dates/{id}', { params: { id } }),

  getBlockedDates: () =>
    apiCall('GET /booking/blocked-dates'),

  updateChecklist: (id: number, data: ChecklistUpdateRequest) =>
    apiCall('PUT /booking/{id}/checklist', { params: { id }, body: data }),

  updatePayment: (id: number, data: PaymentUpdateRequest) =>
    apiCall('PUT /booking/{id}/payment', { params: { id }, body: data }),
};
