import axios from 'axios';
import type { ProfileUpdateRequest, SignUpRequest } from '@happiness/api-contract';
import { apiCall } from './typedApi';
import { secureStorage } from '../storage/secureStorage';
import { API_BASE_URL as BASE_URL } from '../../constants/config';

export const authMobileApi = {
  async login(email, password) {
    const deviceId = await secureStorage.getOrCreateDeviceId();
    return axios.post(`${BASE_URL}/auth/login`, { email, password, deviceId });
  },

  /** 본문(ApiResponse<MemberResponse>)을 돌려준다 */
  signup(data: SignUpRequest) {
    return apiCall('POST /auth/signup', { body: data });
  },

  async logout(allDevices = false) {
    const deviceId = await secureStorage.getOrCreateDeviceId();
    return apiCall('POST /auth/logout', { body: { deviceId, allDevices } });
  },

  updateProfile: (id: number, data: ProfileUpdateRequest) => apiCall('PUT /auth/member/{id}/profile', { params: { id }, body: data }),
  /** 본문(ApiResponse)을 돌려준다 — 값은 res.data.available */
  checkEmail:    (email: string) => apiCall('GET /auth/check-email', { query: { email } }),
  checkProfileName: (name: string) => apiCall('GET /auth/check-profile-name', { query: { name } }),
  // 아이디·비밀번호 찾기 — 재설정 링크는 메일에서 웹(/reset-password)으로 열린다
  findEmail:            (name: string, tel: string) => apiCall('POST /auth/find-email', { body: { name, tel } }),
  requestPasswordReset: (email: string)             => apiCall('POST /auth/password-reset/request', { body: { email } }),
  getMember:     (id: number) => apiCall('GET /auth/member/{id}', { params: { id } }),
  getStats:      (id: number) => apiCall('GET /auth/member/{id}/stats', { params: { id } }),
  // 회원 탈퇴 — 사진·시리즈·댓글·보드 등 함께 삭제 (서버 MemberService.deleteAccount)
  deleteAccount: (id: number) => apiCall('DELETE /auth/member/{id}', { params: { id } }),
};
