import React, { useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import HappyConversation, { avatar, iconBtn, textBtn } from '../components/assistant/HappyConversation';
import HappyLens from '../components/assistant/HappyLens';

/**
 * 해피와 대화 — 크게 보기. 앱 어디서든 오른쪽 아래 렌즈 해피(ChatWidget)를 누르면 같은 대화가 창으로 열린다.
 * 모임 목록 카드에서 쓴 말(?q=)은 들어오자마자 한 번 보낸다. 대화 몸통은 HappyConversation.
 */
export default function HappyChatPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const q = useRef(params.get('q')).current;
  const clearRef = useRef<(() => void) | null>(null);
  const [, force] = React.useReducer((x: number) => x + 1, 0);

  React.useEffect(() => { if (q) setParams({}, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ height: 'var(--app-vh)', display: 'flex', flexDirection: 'column', background: COLORS.bg }}>
      <header style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', paddingTop: 'calc(10px + env(safe-area-inset-top, 0px))',
        background: COLORS.surface, borderBottom: `1px solid ${COLORS.border}`, flexShrink: 0,
      }}>
        <button type="button" className="hc-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/gatherings'))}
          aria-label="뒤로" style={iconBtn}>‹</button>
        <span style={{ ...avatar, background: 'transparent' }}><HappyLens size={32} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: COLORS.text }}>해피</h1>
          <p style={{ margin: 0, fontSize: 12, color: COLORS.textMuted }}>말한 내용은 저장하지 않아요</p>
        </div>
        <button type="button" className="hc-btn" onClick={() => { clearRef.current?.(); force(); }} style={textBtn}>새 대화</button>
      </header>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingBottom: 'env(safe-area-inset-bottom, 0px)', background: COLORS.surface }}>
        <HappyConversation screen={location.pathname} initialQuery={q} clearRef={clearRef} />
      </div>
    </div>
  );
}
