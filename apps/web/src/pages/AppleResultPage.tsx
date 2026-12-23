import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import useAuthStore from '../store/authStore';
import { authApi } from '../services/api';
import { apiErrorMessage } from '../utils/errorMessage';
import { readAppleResult } from '../utils/oauthState';

/**
 * Apple Sign In 결과 페이지.
 * Apple은 form_post로 백엔드로 redirect → 백엔드가 이 URL로 redirect하며
 * accessToken, refreshToken, memberId를 주소 # 뒤에 싣는다(2026-12-13 — 예전 서버는 ? 쿼리, 둘 다 읽는다).
 * 읽은 뒤 주소에서 지워 방문 기록·공유 주소에 토큰이 남지 않게 한다. 실패는 ?error=.
 */
export default function AppleResultPage() {
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    const { accessToken, refreshToken, memberId, error: err } = readAppleResult(window.location.hash, window.location.search);
    window.history.replaceState(window.history.state, '', window.location.pathname);

    if (err || !accessToken || !memberId) {
      setError('Apple 로그인에 실패했습니다. 다시 시도해주세요.');
      return;
    }

    (async () => {
      try {
        const res = await authApi.getMember(memberId);
        const member = res.data ?? res;
        useAuthStore.getState().loginSuccess(accessToken, refreshToken, member);
        navigate('/explore', { replace: true });
      } catch (err) {
        setError(apiErrorMessage(err, 'Apple 로그인 처리 중 오류가 발생했습니다.'));
      }
    })();
  }, [navigate]);

  if (error) return <CallbackError message={error} />;
  return <CallbackLoading label="Apple 로그인 처리 중..." />;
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
  minHeight: 'var(--app-vh)', background: COLORS.darkBg,
  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16,
};
const spinnerStyle: React.CSSProperties = {
  width: 36, height: 36, borderRadius: '50%',
  border: '3px solid rgba(255,255,255,0.15)', borderTopColor: COLORS.darkAccent,
  animation: 'spin 0.8s linear infinite',
};
const backBtnStyle: React.CSSProperties = {
  padding: '10px 24px', borderRadius: 10, border: 'none',
  background: COLORS.darkAccent, color: COLORS.darkOnAccent, fontWeight: 700, cursor: 'pointer',
};
