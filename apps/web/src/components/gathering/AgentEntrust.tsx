import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { COLORS } from '../../constants/colors';

/**
 * 해피에게 맡기기 — 모임 목록 맨 위 한 줄(PLANNING_happy-agent.md, DESIGN_PROMPT_happy-chat.md).
 * 여기서 쓴 말은 해피와 대화(/happy)로 이어진다 — 계획·확인할 일·날짜 묻기·인스타 글은 대화 안에서.
 */
const EXAMPLES = ['다음 주 토요일 한강 야경 6명', '할 일 확인', '인스타 글 써줘'];

export default function AgentEntrust() {
  const navigate = useNavigate();
  const [text, setText] = useState('');

  const go = (t: string) => {
    const q = t.trim();
    navigate(q ? `/happy?q=${encodeURIComponent(q)}` : '/happy');
  };

  return (
    <section aria-labelledby="agent-entrust-title" style={{
      border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 16, background: COLORS.surface, marginBottom: 24,
    }}>
      <style>{`.ae-in:focus-visible, .ae-btn:focus-visible, .ae-chip:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .ae-btn:hover:not(:disabled) { background: ${COLORS.accent}; } .ae-chip:hover { background: ${COLORS.border}; }`}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <span aria-hidden="true" style={avatar}>해</span>
        <h2 id="agent-entrust-title" style={{ margin: 0, fontSize: 15, fontWeight: 800, color: COLORS.text }}>
          해피에게 맡기기 <span style={{ fontWeight: 500, color: COLORS.textMuted }}>· 한 줄이면 모임을 열고 끝까지 챙겨요</span>
        </h2>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); go(text); }} style={{ display: 'flex', gap: 8 }}>
        <label htmlFor="agent-goal" className="sr-only">해피에게 할 말</label>
        <input id="agent-goal" className="ae-in" value={text} onChange={(e) => setText(e.target.value)} maxLength={200}
          placeholder="예) 다음 주 토요일 한강 야경 6명" autoComplete="off"
          style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 14px', borderRadius: 12, border: `1px solid ${COLORS.border}`, fontSize: 15, background: COLORS.fill, color: COLORS.text }} />
        <button type="submit" className="ae-btn" style={primaryBtn}>해피에게</button>
      </form>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        {EXAMPLES.map((ex) => (
          <button key={ex} type="button" className="ae-chip" onClick={() => go(ex)} style={chip}>{ex}</button>
        ))}
      </div>
    </section>
  );
}

const avatar: React.CSSProperties = {
  width: 32, height: 32, borderRadius: '50%', background: COLORS.text, color: COLORS.surface,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800, flexShrink: 0,
};
const primaryBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: COLORS.surface,
  fontSize: 14, fontWeight: 700, cursor: 'pointer', flexShrink: 0, transition: 'background .12s',
};
const chip: React.CSSProperties = {
  minHeight: 32, padding: '0 12px', borderRadius: 999, border: 'none', background: COLORS.fill, color: COLORS.textSecondary, fontSize: 12, cursor: 'pointer',
};
