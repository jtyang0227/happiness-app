import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../services/api';
import { COLORS } from '../constants/colors';
import useAuthStore from '../store/authStore';
import { consumeGoogleState } from '../utils/googleOAuth';
import { trackEvent } from '../utils/analytics';
import { toast } from '../utils/toast';

export default function GoogleCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);
  // 코드는 한 번만 쓸 수 있다 — 개발 모드 StrictMode가 effect를 두 번 돌려도 교환은 한 번
  const started = useRef(false);

  // 잠든 서버가 깨는 동안(30~60초) 멈춘 것처럼 보이지 않게 — 6초가 지나면 안내를 바꾼다
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const { ok, returnPath } = consumeGoogleState(params.get('state'));
    // 구글 화면에서 "취소"하면 error=access_denied로 돌아온다 — 실패가 아니라 그냥 돌아가기.
    // 말없이 로그인 화면만 다시 뜨면 "안 눌렸나?" 싶으니 한 줄 알리고, 하던 곳 주소는 그대로 넘긴다
    if (params.get('error') === 'access_denied') {
      toast('Google 로그인을 취소했어요.', { kind: 'info' });
      navigate('/login', { replace: true, state: { from: splitPath(returnPath) } });
      return;
    }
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
        // 응답이 없으면(시간 초과·연결 끊김) 서버 사유가 없다 — 다시 시도하면 되는 상황이라고 알려 준다
        setError(err?.response?.data?.message
          || (!err?.response ? '서버 응답이 늦어 로그인을 마치지 못했어요. 다시 시도해 주세요.' : 'Google 로그인에 실패했습니다. 다시 시도해주세요.'));
      }
    })();
  }, [navigate]);

  if (error) return <CallbackError message={error} />;
  return <CallbackLoading label={slow ? '서버를 깨우는 중이에요. 1분쯤 걸릴 수 있어요...' : 'Google 로그인 처리 중...'} />;
}

/** '/gatherings/3?tab=info' → { pathname, search } — 로그인 화면이 ProtectedRoute와 같은 모양으로 받는다 */
function splitPath(path: string) {
  const i = path.indexOf('?');
  return i < 0 ? { pathname: path, search: '' } : { pathname: path.slice(0, i), search: path.slice(i) };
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
