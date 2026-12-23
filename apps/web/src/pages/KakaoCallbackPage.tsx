import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../services/api';
import { COLORS } from '../constants/colors';
import useAuthStore from '../store/authStore';
import { apiErrorMessage } from '../utils/errorMessage';
import { consumeOAuthState } from '../utils/oauthState';

export default function KakaoCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code) {
      setError('인증 코드를 받지 못했습니다.');
      return;
    }
    // 이 탭의 로그인 버튼에서 시작한 요청이 아니면 코드를 쓰지 않는다(로그인 CSRF)
    if (!consumeOAuthState('kakao', params.get('state'))) {
      setError('로그인 요청을 확인하지 못했어요. 로그인 화면에서 다시 시도해 주세요.');
      return;
    }

    (async () => {
      try {
        const res = await authApi.kakaoLogin(code);
        const { accessToken, refreshToken, member } = res.data ?? res;
        useAuthStore.getState().loginSuccess(accessToken, refreshToken, member);
        navigate('/explore', { replace: true });
      } catch (err) {
        setError(apiErrorMessage(err, '카카오 로그인에 실패했습니다. 다시 시도해주세요.'));
      }
    })();
  }, [navigate]);

  if (error) {
    return (
      <div style={{
        minHeight: 'var(--app-vh)', background: COLORS.darkBg,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16,
      }}>
        <div style={{ color: '#ff9090', fontSize: 15 }}>{error}</div>
        <button
          onClick={() => navigate('/login')}
          style={{
            padding: '10px 24px', borderRadius: 10, border: 'none',
            background: COLORS.darkAccent, color: COLORS.darkOnAccent, fontWeight: 700, cursor: 'pointer',
          }}
        >
          로그인으로 돌아가기
        </button>
      </div>
    );
  }

  return (
    <div style={{
      minHeight: 'var(--app-vh)', background: COLORS.darkBg,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16,
    }}>
      <div style={{
        width: 36, height: 36, borderRadius: '50%',
        border: '3px solid rgba(255,255,255,0.15)', borderTopColor: COLORS.darkAccent,
        animation: 'spin 0.8s linear infinite',
      }} />
      <div style={{ color: COLORS.darkTextSub, fontSize: 14 }}>카카오 로그인 처리 중...</div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
