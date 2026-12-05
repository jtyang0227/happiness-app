import { apiCall } from '../api/typedApi';
import type { DeliveryActionRequest, DeliveryCreateRequest } from '@happiness/api-contract';

export const deliveryApi = {
  create: (data: DeliveryCreateRequest) => apiCall('POST /delivery', { body: data }),
  getMyList: () => apiCall('GET /delivery'),
  // 비밀번호는 본문으로만 보낸다(쿼리에 실으면 서버 로그에 남는다)
  getDetail: (token: string, password?: string | null) => apiCall('POST /delivery/{token}', { params: { token }, body: { password } }),
  markViewed: (token: string) => apiCall('PUT /delivery/{token}/view', { params: { token } }),
  approve: (token: string, data: DeliveryActionRequest) => apiCall('PUT /delivery/{token}/approve', { params: { token }, body: data }),
  reject: (token: string, data: DeliveryActionRequest) => apiCall('PUT /delivery/{token}/reject', { params: { token }, body: data }),
  delete: (id: number) => apiCall('DELETE /delivery/{id}', { params: { id } }),
  getSelections: (id: number) => apiCall('GET /delivery/{id}/selections', { params: { id } }),
};
