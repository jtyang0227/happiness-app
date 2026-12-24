import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { COLORS } from '../../constants/colors';
import { assistantApi } from '../../services/assistantApi';
import { useUpload } from '../../contexts/UploadContext';
import BottomSheet from '../common/BottomSheet';
import HappyLens from './HappyLens';
import HappyConversation, { screenOf } from './HappyConversation';

const GREETING = {
  portfolio: '안녕하세요! 촬영 문의나 예약 절차가 궁금하시면 편하게 물어보세요 😊',
};

/**
 * 오른쪽 아래 떠 있는 도우미(2026-12-24, DESIGN_PROMPT_happy-app-guide.md 2차).
 * - 앱 어디서든: 렌즈 해피 아이콘 하나 → 누르면 해피 대화(휴대폰 하단 시트, PC 오른쪽 패널). POST /happy/chat에 지금 화면을 함께 보낸다.
 * - 비로그인 + /portfolio/:profileName: 그 작가의 상담 도우미(공개 엔드포인트, 예전 그대로)
 * 저절로 뜨는 말풍선은 없다. 아래로 스크롤하는 동안은 휴대폰에서 옆으로 비킨다.
 */
export const OPEN_ASSISTANT_EVENT = 'happiness:open-assistant';
/** 어디서든 해피 창을 연다(프로필 설정의 "AI 도움말" 등) */
export const openAssistant = () => window.dispatchEvent(new Event(OPEN_ASSISTANT_EVENT));

export default function ChatWidget() {
  const { user } = useAuth();
  const location = useLocation();
  const upload = useUpload();

  const isPortfolioPage = /^\/portfolio\/[^/]+$/.test(location.pathname);
  // 사진 올리기 화면, 아래 업로드 알림이 떠 있는 동안엔 숨긴다(같은 오른쪽 아래 자리). /happy는 그 자체가 대화 화면.
  const hidden = location.pathname === '/photo/new' || location.pathname === '/happy' || upload.items.length > 0 || upload.notices.length > 0;
  if (hidden) return null;
  // 비로그인 방문객이 작가 포트폴리오에 있으면 그 작가 상담 도우미(예전 그대로), 나머지는 앱 길잡이 해피
  if (!user && isPortfolioPage) return <VisitorChat />;
  return <HappyDock />;
}

/** 방문객 상담 도우미 — 비로그인 + /portfolio/:profileName. 해피 길잡이와 따로 둔다(작가 대신 답하는 창). */
function VisitorChat() {
  const location = useLocation();
  const mode = 'portfolio' as const;

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([{ role: 'model', content: GREETING[mode], local: true }]);
    }
    // eslint-disable-next-line
  }, [open]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, loading]);

  // 모바일에서 떠 있는 버튼이 목록 카드·버튼을 가리던 문제: 아래로 스크롤하는 동안은 옆으로 숨기고, 위로 올리면 다시 보인다.
  // (숨김 스타일은 아래 CSS에서 767px 이하에만 적용 — 데스크탑은 그대로)
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > lastY + 8 && y > 80) setTucked(true);
      else if (y < lastY - 8 || y <= 80) setTucked(false);
      if (Math.abs(y - lastY) > 8) lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => { setTucked(false); }, [location.pathname]);

  // 휴대폰 회원 화면에선 떠 있는 버튼이 하단 메뉴·＋ 바로 위에 붙어 사진·버튼을 가렸다 → 버튼을 빼고
  // 프로필 설정·업무 화면의 "AI 도움말" 링크가 이 이벤트로 연다(openAssistant)
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_ASSISTANT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_ASSISTANT_EVENT, onOpen);
  }, []);

  // 다른 작가 포트폴리오로 옮기면 대화를 초기화한다.
  useEffect(() => {
    setMessages([]);
    setOpen(false);
  }, [location.pathname]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const nextMessages = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    const history = nextMessages
      .filter(m => !m.local)
      .map(m => ({ role: m.role, content: m.content }));

    try {
      const res = await assistantApi.chatPublic(text, history.slice(0, -1));
      setMessages(prev => [...prev, { role: 'model', content: res.reply }]);
    } catch (err) {
      const errMsg = err?.response?.data?.error || 'AI 어시스턴트에 연결하지 못했어요. 잠시 후 다시 시도해주세요.';
      setMessages(prev => [...prev, { role: 'model', content: errMsg, error: true }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      <style>{`
        @keyframes assistant-fade-in {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .assistant-fab {
          bottom: 24px;
        }
        .assistant-panel {
          bottom: 88px;
        }
        .assistant-fab { transition: background 0.15s, transform 0.25s ease, opacity 0.2s ease; }
        @media (max-width: 767px) {
          .assistant-fab   { bottom: calc(84px + env(safe-area-inset-bottom)); width: 46px !important; height: 46px !important; font-size: 19px !important; }
          .assistant-fab.tucked { transform: translateX(84px); opacity: 0; pointer-events: none; }
          .assistant-panel { bottom: calc(148px + env(safe-area-inset-bottom)); }
        }
      `}</style>

      {/* 채팅 패널 */}
      {open && (
        <div className="assistant-panel" style={{
          position: 'fixed',
          right: 20,
          width: 340,
          maxWidth: 'calc(100vw - 40px)',
          height: 460,
          maxHeight: 'calc(var(--app-vh) - 160px - env(safe-area-inset-bottom, 0px))',
          background: COLORS.surface,
          border: `1px solid ${COLORS.border}`,
          borderRadius: 16,
          boxShadow: '0 8px 28px rgba(0,0,0,0.12)',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 1000,
          animation: 'assistant-fade-in 0.2s ease both',
        }}>
          {/* 헤더 */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '14px 16px', borderBottom: `1px solid ${COLORS.border}`,
          }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>
              상담 도우미
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="닫기"
              style={{
                border: 'none', background: 'transparent', cursor: 'pointer',
                fontSize: 18, color: COLORS.textMuted, lineHeight: 1, padding: 4,
              }}
            >×</button>
          </div>

          {/* 메시지 목록 */}
          <div ref={listRef} style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {messages.map((m, i) => (
              <div key={i} style={{
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '85%',
                background: m.role === 'user' ? COLORS.primary : (m.error ? COLORS.dangerTonal : COLORS.surfaceDim),
                color: m.role === 'user' ? '#fff' : (m.error ? COLORS.dangerText : COLORS.text),
                borderRadius: 14,
                padding: '9px 13px',
                fontSize: 13,
                lineHeight: 1.5,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}>
                {m.content}
              </div>
            ))}
            {loading && (
              <div style={{
                alignSelf: 'flex-start', background: COLORS.surfaceDim, color: COLORS.textMuted,
                borderRadius: 14, padding: '9px 13px', fontSize: 13,
              }}>
                입력 중...
              </div>
            )}
          </div>

          {/* 입력창 */}
          <div style={{ display: 'flex', gap: 8, padding: 12, borderTop: `1px solid ${COLORS.border}` }}>
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="메시지를 입력하세요..."
              rows={1}
              style={{
                flex: 1, resize: 'none', border: `1px solid ${COLORS.border}`,
                borderRadius: 10, padding: '9px 11px', fontSize: 13,
                color: COLORS.text, outline: 'none', fontFamily: 'inherit',
                background: COLORS.surfaceDim,
              }}
            />
            <button
              onClick={handleSend}
              disabled={loading || !input.trim()}
              aria-label="전송"
              style={{
                border: 'none', borderRadius: 10, padding: '0 16px',
                background: (loading || !input.trim()) ? COLORS.textHint : COLORS.primary,
                color: '#fff', fontSize: 13, fontWeight: 700,
                cursor: (loading || !input.trim()) ? 'not-allowed' : 'pointer',
              }}
            >
              전송
            </button>
          </div>
        </div>
      )}

      {/* 플로팅 버튼 */}
      <button
        className={`assistant-fab${tucked && !open ? ' tucked' : ''}`}
        onClick={() => setOpen(o => !o)}
        aria-label={open ? '어시스턴트 닫기' : '어시스턴트 열기'}
        style={{
          position: 'fixed', right: 20,
          width: 52, height: 52, borderRadius: '50%',
          border: 'none', background: COLORS.primary, color: '#fff',
          fontSize: 22, cursor: 'pointer',
          boxShadow: '0 4px 14px rgba(0,0,0,0.16)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000,
        }}
        onMouseEnter={e => { e.currentTarget.style.background = COLORS.primaryDark; }}
        onMouseLeave={e => { e.currentTarget.style.background = COLORS.primary; }}
      >
        {open ? '×' : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true" style={{ display: 'block' }}><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z" /></svg>}
      </button>
    </>
  );
}

function useIsPhone() {
  const q = '(max-width: 767px)';
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(q).matches));
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    if (!mq) return undefined;
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/** 앱 길잡이 해피 — 렌즈 해피 아이콘 + 대화 창 */
function HappyDock() {
  const location = useLocation();
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [tucked, setTucked] = useState(false);
  const fabRef = useRef<HTMLButtonElement>(null);
  const closeSheet = useRef<(() => void) | null>(null);
  const screen = screenOf(location.pathname, location.search);

  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > lastY + 8 && y > 80) setTucked(true);
      else if (y < lastY - 8 || y <= 80) setTucked(false);
      if (Math.abs(y - lastY) > 8) lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => { setTucked(false); }, [location.pathname]);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_ASSISTANT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_ASSISTANT_EVENT, onOpen);
  }, []);

  // PC 패널: Esc로 닫고 아이콘으로 초점을 돌려준다
  useEffect(() => {
    if (!open || phone) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); fabRef.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, phone]);

  const close = () => setOpen(false);
  // 답 속 링크로 다른 화면에 갈 때 — 휴대폰 시트는 닫힘 애니메이션과 함께
  const leave = () => { if (phone) closeSheet.current?.(); else setOpen(false); };

  const title = (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <HappyLens size={30} />
      <span>해피</span>
      <Link to="/happy" onClick={leave} className="hd-big" style={bigLink}>크게 보기</Link>
    </span>
  );

  return (
    <>
      <style>{`
        .happy-fab { bottom: 24px; transition: transform 0.25s ease, opacity 0.2s ease, box-shadow 0.15s; }
        .happy-fab:hover { box-shadow: 0 4px 16px rgba(0,0,0,0.16); }
        .happy-fab:active { transform: scale(0.96); }
        .happy-fab:focus-visible, .hd-big:focus-visible, .hd-close:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .happy-fab.panel-open { right: 424px !important; }
        @media (max-width: 767px) {
          .happy-fab { bottom: calc(84px + env(safe-area-inset-bottom)); right: 16px !important; width: 52px !important; height: 52px !important; }
          .happy-fab.tucked { transform: translateX(84px); opacity: 0; pointer-events: none; }
        }
        @media (prefers-reduced-motion: reduce) { .happy-fab { transition: none; } .happy-fab:active { transform: none; } }
        @keyframes hd-in { from { transform: translateX(24px); opacity: 0; } to { transform: none; opacity: 1; } }
        .hd-panel { animation: hd-in .22s ease-out both; }
        @media (prefers-reduced-motion: reduce) { .hd-panel { animation: none; } }
      `}</style>

      {!(open && phone) && (
        <button
          ref={fabRef}
          type="button"
          className={`happy-fab${tucked && !open ? ' tucked' : ''}${open && !phone ? ' panel-open' : ''}`}
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? '해피 창 닫기' : '해피와 이야기하기'}
          aria-expanded={open}
          title="해피와 이야기하기"
          style={{
            position: 'fixed', right: 24, width: 56, height: 56, borderRadius: '50%', zIndex: 1000,
            border: `1px solid ${COLORS.border}`, background: COLORS.surface, padding: 0, cursor: 'pointer',
            boxShadow: '0 2px 10px rgba(0,0,0,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <HappyLens size={40} />
        </button>
      )}

      {open && phone && (
        <BottomSheet title={title} onClose={close} closeRef={closeSheet} maxWidth={480}>
          <div style={{ height: 'calc(var(--app-vh) * 0.74)', display: 'flex', flexDirection: 'column' }}>
            <HappyConversation screen={screen} onLeave={leave} />
          </div>
        </BottomSheet>
      )}

      {open && !phone && (
        <aside className="hd-panel" role="dialog" aria-label="해피" style={{
          position: 'fixed', top: 58, right: 0, bottom: 0, width: 400, zIndex: 1001,
          background: COLORS.surface, borderLeft: `1px solid ${COLORS.border}`, boxShadow: '-4px 0 20px rgba(0,0,0,0.06)',
          display: 'flex', flexDirection: 'column',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 8px 10px 20px', borderBottom: `1px solid ${COLORS.border}`, flexShrink: 0 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: COLORS.text }}>{title}</h2>
            <button type="button" className="hd-close" onClick={() => { close(); fabRef.current?.focus(); }} aria-label="해피 창 닫기" style={{
              width: 44, height: 44, border: 'none', background: 'transparent', cursor: 'pointer', color: COLORS.text,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0,
            }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" /></svg>
            </button>
          </div>
          <HappyConversation screen={screen} onLeave={leave} />
        </aside>
      )}
    </>
  );
}

const bigLink: React.CSSProperties = {
  fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, textDecoration: 'underline', textUnderlineOffset: 3,
};
