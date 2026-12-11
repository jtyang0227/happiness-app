import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../services/api';
import { COLORS } from '../constants/colors';
import useAuthStore from '../store/authStore';
import { consumeGoogleState } from '../utils/googleOAuth';
import { trackEvent } from '../utils/analytics';

export default function GoogleCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  // 코드는 한 번만 쓸 수 있다 — 개발 모드 StrictMode가 effect를 두 번 돌려도 교환은 한 번
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const { ok, returnPath } = consumeGoogleState(params.get('state'));
    // 구글 화면에서 "취소"하면 error=access_denied로 돌아온다 — 실패가 아니라 그냥 돌아가기
    if (params.get('error') === 'access_denied') { navigate('/login', { replace: true }); return; }
    if (!code) { setError('인증 코드를 받지 못했습니다.'); return; }
    if (!ok) { setError('로그인 요청이 만료됐어요. 다시 시도해 주세요.'); return; }

    (async () => {
      try {
        const res = await authApi.googleLogin(code);
        const { accessToken, refreshToken, member } = res.data ?? res;
        useAuthStore.getState().loginSuccess(accessToken, refreshToken, member);
        trackEvent('login', { method: 'google' });
        navigate(returnPath, { replace: true });
      } catch (err) {
        setError(err?.response?.data?.message || 'Google 로그인에 실패했습니다. 다시 시도해주세요.');
      }
    })();
  }, [navigate]);

  if (error) return <CallbackError message={error} />;
  return <CallbackLoading label="Google 로그인 처리 중..." />;
}

function CallbackLoading({ label }: { label?: any }) {
  return (
    <div style={centerStyle}>
      <div style={spinnerStyle} />
      <div style={{ color: COLORS.darkTextSub, fontSize: 14 }}>{label}</div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function CallbackError({ message }: { message?: any }) {
  const navigate = useNavigate();
  return (
    <div style={{ ...centerStyle, gap: 16 }}>
      <div style={{ color: '#ff9090', fontSize: 15 }}>{message}</div>
      <button onClick={() => navigate('/login')} style={backBtnStyle}>
        로그인으로 돌아가기
      </button>
    </div>
  );
}

const centerStyle: React.CSSProperties = {
  minHeight: '100vh', background: COLORS.darkBg,
  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16,
};
const spinnerStyle: React.CSSProperties = {
  width: 36, height: 36, borderRadius: '50%',
  border: '3px solid #1e1e3a', borderTopColor: COLORS.primary,
  animation: 'spin 0.8s linear infinite',
};
const backBtnStyle: React.CSSProperties = {
  padding: '10px 24px', borderRadius: 10, border: 'none',
  background: COLORS.primary, color: '#fff', fontWeight: 700, cursor: 'pointer',
};
