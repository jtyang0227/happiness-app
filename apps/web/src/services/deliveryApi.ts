import { apiCall } from '../api/typedApi';
import type { DeliveryActionRequest, DeliveryCreateRequest } from '@happiness/api-contract';

type Id = number | string;

export const deliveryApi = {
  create: (data: DeliveryCreateRequest) => apiCall('POST /delivery', { body: data }),
  getMyList: () => apiCall('GET /delivery'),
  /** 비밀번호는 쿼리가 아니라 본문으로(서버 로그 노출 방지) */
  getDetail: (token: string, password?: string | null) => apiCall('POST /delivery/{token}', { params: { token }, body: { password } }),
  markViewed: (token: string) => apiCall('PUT /delivery/{token}/view', { params: { token } }),
  approve: (token: string, data: DeliveryActionRequest) => apiCall('PUT /delivery/{token}/approve', { params: { token }, body: data }),
  reject: (token: string, data: DeliveryActionRequest) => apiCall('PUT /delivery/{token}/reject', { params: { token }, body: data }),
  delete: (id: Id) => apiCall('DELETE /delivery/{id}', { params: { id } }),
  getSelections: (id: Id) => apiCall('GET /delivery/{id}/selections', { params: { id } }),
};
