/**
 * apiClient.js — 운영 환경 수준 Axios 인스턴스
 *
 * 포함 기능:
 * - Bearer 토큰 자동 첨부
 * - 401 응답 시 자동 토큰 재발급 (refresh queue로 race condition 방지)
 * - X-Trace-Id, X-Device-Id 헤더 자동 첨부
 * - 재발급 실패 시 로그아웃 처리
 */

import axios from 'axios';
import { getAuthStore } from '../store/authStore';
import { REQUEST_TIMEOUT, serverAwake, trackRequest, wakeServer } from '../utils/serverWake';

// 요청이 끝났을 때 부를 함수(utils/serverWake) — 요청 설정에 붙여 응답 인터셉터까지 가져간다
declare module 'axios' {
  interface InternalAxiosRequestConfig { waitDone?: (answered: boolean) => void; wokeOnce?: boolean }
}

export const BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';
const WAKE_URL = `${BASE_URL}/flags`;
const DEVICE_ID_KEY = 'deviceId';

// ── 디바이스 ID: 탭 세션 유지 ───────────────────────────────────────
function getDeviceId() {
  let id = sessionStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = 'web-' + Math.random().toString(36).slice(2, 18);
    sessionStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

function generateTraceId() {
  return Math.random().toString(36).slice(2, 18);
}

// ── Axios 인스턴스 ─────────────────────────────────────────────────
export const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: REQUEST_TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ── Refresh Token 큐 (race condition 방지) ──────────────────────────
let isRefreshing = false;
let refreshSubscribers = [];

function onRefreshed(accessToken) {
  refreshSubscribers.forEach(cb => cb(null, accessToken));
  refreshSubscribers = [];
}

function onRefreshFailed(error) {
  refreshSubscribers.forEach(cb => cb(error, null));
  refreshSubscribers = [];
}

function subscribeToRefresh() {
  return new Promise((resolve, reject) => {
    refreshSubscribers.push((error, token) => {
      if (error) reject(error);
      else resolve(token);
    });
  });
}

// ── 토큰 재발급 (직접 axios 호출 - apiClient 순환 참조 방지) ──────────
async function doRefreshToken(refreshToken, deviceId) {
  if (!serverAwake()) await wakeServer(WAKE_URL);
  const res = await axios.post(`${BASE_URL}/auth/refresh`, {
    refreshToken,
    deviceId,
  });
  return res.data.data; // { accessToken, refreshToken, ... }
}

/**
 * access token 재발급 — 동시에 여러 곳에서 불러도 재발급은 한 번(큐).
 * 실패하면 로그아웃. 응답 인터셉터와 실시간 스트림(utils/eventStream)이 같이 쓴다.
 */
export async function refreshAccessToken(): Promise<string> {
  const store = getAuthStore();
  if (!store.refreshToken) {
    store.logout();
    throw new Error('로그인이 필요합니다.');
  }
  if (isRefreshing) return subscribeToRefresh() as Promise<string>;
  isRefreshing = true;
  try {
    const tokenData = await doRefreshToken(store.refreshToken, getDeviceId());
    store.setTokens(tokenData.accessToken, tokenData.refreshToken);
    onRefreshed(tokenData.accessToken);
    return tokenData.accessToken;
  } catch (refreshError) {
    onRefreshFailed(refreshError);
    // 서버가 refresh token을 거절했을 때만 로그아웃 — 연결 끊김·429·5xx는 잠깐의 문제라 로그인을 유지한다
    // (예전엔 요청이 몰려 429가 한 번 나면 로그인 화면으로 튕겼다)
    if (!isTransientFailure(refreshError)) store.logout();
    throw refreshError;
  } finally {
    isRefreshing = false;
  }
}

// ── 새로고침 직후 access token 복구 ───────────────────────────────────
// access token은 메모리에만 있어 새로고침하면 사라진다. 공개 GET(모임 피드·작업 상세 등)은 토큰이 없어도 401이 아니라서
// 아래 401 재발급이 돌지 않고, 서버가 "…ByMe"(내가 좋아요·감상했는지)를 항상 false로 돌려줬다(알려진 갭).
// refresh token이 있는데 access token이 없으면 요청 전에 한 번 재발급한다. 실패하면 로그아웃하지 않고(공개 화면에서 튕기지 않게)
// 이 페이지에서는 다시 시도하지 않은 채 토큰 없이 보낸다 — 진짜 만료 처리는 기존 401 흐름이 맡는다.
let restoreFailed = false;

async function restoreAccessToken(store) {
  if (store.accessToken || !store.refreshToken || restoreFailed) return store.accessToken;
  if (isRefreshing) {
    try { return await subscribeToRefresh(); } catch { return null; }
  }
  isRefreshing = true;
  try {
    const tokenData = await doRefreshToken(store.refreshToken, getDeviceId());
    store.setTokens(tokenData.accessToken, tokenData.refreshToken);
    onRefreshed(tokenData.accessToken);
    return tokenData.accessToken;
  } catch (e) {
    if (!isTransientFailure(e)) restoreFailed = true;
    onRefreshFailed(e);
    return null;
  } finally {
    isRefreshing = false;
  }
}

/**
 * 전시장(Godot)이 이 탭의 로그인을 빌려 쓸 때 — access token만 건네고 refresh token은 주지 않는다.
 * stale은 서버가 401을 돌려준 토큰. 로그인이 풀렸으면 조용히 정리한다(전시장 안에서 로그인 화면으로 튕기지 않게).
 */
export async function lendAccessToken(stale = ''): Promise<{ code: 200 | 401 | 0; token: string }> {
  if (stale && getAuthStore().accessToken === stale) getAuthStore().dropAccessToken();
  const token = await restoreAccessToken(getAuthStore());
  if (token) return { code: 200, token };
  if (getAuthStore().refreshToken && !restoreFailed) return { code: 0, token: '' };
  getAuthStore().clearAuth();
  return { code: 401, token: '' };
}

function isTransientFailure(e) {
  const status = e?.response?.status;
  return !status || status === 429 || status >= 500;
}

const AUTH_REQUEST = /\/auth\/(login|signup|refresh|oauth|find-email|password-reset)/;


// ── Request Interceptor ─────────────────────────────────────────────
apiClient.interceptors.request.use(
  async (config) => {
    config.waitDone = trackRequest();
    // 조회는 바로 보내고 실패하면 다시 보낸다(응답 인터셉터). 저장·발송은 두 번 가면 안 되므로 깨어난 것을 보고 한 번만 보낸다.
    if (config.method !== 'get' && !serverAwake()) await wakeServer(WAKE_URL);
    const store = getAuthStore();
    const accessToken = AUTH_REQUEST.test(config.url || '') ? store.accessToken : await restoreAccessToken(store);
    if (accessToken) {
      config.headers['Authorization'] = `Bearer ${accessToken}`;
    }
    config.headers['X-Trace-Id'] = generateTraceId();
    config.headers['X-Device-Id'] = getDeviceId();
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Response Interceptor ────────────────────────────────────────────
apiClient.interceptors.response.use(
  (response) => { response.config.waitDone?.(true); return response; },
  async (error) => {
    const originalRequest = error.config;

    // 잠든 서버는 브라우저 요청을 바로 끊기도 한다 — 깨어날 때까지 기다렸다가 조회만 한 번 다시 보낸다
    if (error.code === 'ERR_NETWORK' && originalRequest?.method === 'get' && !originalRequest.wokeOnce && !serverAwake()) {
      const awake = await wakeServer(WAKE_URL);
      if (awake) {
        originalRequest.waitDone?.(false);
        originalRequest.wokeOnce = true;
        return apiClient(originalRequest);
      }
    }
    originalRequest?.waitDone?.(!!error.response);

    // 로그인·회원가입 같은 인증 요청의 401은 "자격 증명이 틀림"이지 "토큰 만료"가 아니다.
    // 예전엔 여기서도 재발급→실패→logout()이 돌아 /login을 새로 불러와, 틀린 비밀번호를 넣으면 안내 없이 화면만 새로고침됐다.
    const isAuthRequest = AUTH_REQUEST.test(originalRequest?.url || '');

    // 401 + 재시도 아닌 경우에만 재발급 시도
    if (error.response?.status === 401 && !originalRequest._retry && !isAuthRequest) {
      const store = getAuthStore();
      const refreshToken = store.refreshToken;

      // RefreshToken 없으면 바로 로그아웃
      if (!refreshToken) {
        store.logout();
        return Promise.reject(error);
      }

      originalRequest._retry = true;
      try {
        const newToken = await refreshAccessToken();
        apiClient.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
        originalRequest.headers['Authorization'] = `Bearer ${newToken}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export { getDeviceId };
export default apiClient;
