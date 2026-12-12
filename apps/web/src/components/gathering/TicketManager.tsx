import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { TicketSummary } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import { apiCall } from '../../api/typedApi';
import { toast } from '../../utils/toast';
import { managerPlan } from '../../utils/ticketHelper';
import { kstWallToEpoch } from '../../utils/serverClock';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 예매 매니저 — "지금 할 일" 한 줄 + 버튼 하나, 펼치면 챙기는 순서 5단계.
 * 사람 대신 누르는 일은 없다: 다시 알리기(모임장)·좌석 메모·결과 적기로 안내만 한다.
 * DESIGN_PROMPTS/design/DESIGN_PROMPT_ticket-helper-agent.md
 */
export default function TicketManager({ gatheringId, ticket, serverMs, onChanged }: {
  gatheringId: number; ticket: TicketSummary; serverMs: number; onChanged: () => void;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { steps, now, doneCount } = managerPlan(ticket, serverMs, kstWallToEpoch);
  const a = now.action;

  const nudge = async (kind: 'PLAN' | 'RESULT') => {
    setBusy(true);
    try {
      const r = await apiCall('POST /gatherings/{gatheringId}/ticket/nudge', { params: { gatheringId }, body: { kind } });
      toast(r.sent ? `${r.sent}명에게 다시 알렸어요` : '알릴 사람이 없어요', { kind: r.sent ? 'success' : 'info' });
      onChanged();
    } catch (e: any) {
      toast(apiErrorMessage(e, '알림을 보내지 못했어요. 잠시 뒤 다시 해 주세요.'), { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  let button: React.ReactNode = null;
  const btn: React.CSSProperties = {
    minHeight: 40, padding: '0 16px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#FFFFFF',
    fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start',
  };
  if (a.type === 'edit') button = <Link className="tm-btn" to={`/gatherings/${gatheringId}/edit`} style={btn}>오픈 일정 적기</Link>;
  else if (a.type === 'plan') button = <Link className="tm-btn" to={`/gatherings/${gatheringId}/ticket`} style={btn}>좌석 메모 쓰기</Link>;
  else if (a.type === 'nudge') {
    button = (
      <button className="tm-btn" type="button" disabled={busy} onClick={() => nudge(a.kind)} style={{ ...btn, opacity: busy ? 0.6 : 1 }}>
        {busy ? '보내는 중' : `${a.count}명에게 다시 알리기`}
      </button>
    );
  } else if (a.type === 'result') {
    button = (
      <button className="tm-btn" type="button" style={btn}
        onClick={() => document.getElementById('ticket-result')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
        결과 적기
      </button>
    );
  }

  return (
    <div style={{ background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 16, marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <style>{`.tm-btn:focus-visible,.tm-toggle:focus-visible{outline:2px solid ${COLORS.primary};outline-offset:2px}`}</style>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: COLORS.textSecondary }}>예매 매니저 · 지금 할 일</span>
        <span style={{ fontSize: 12, color: COLORS.textMuted }}>{doneCount}/{steps.length}</span>
      </div>
      <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <strong style={{ fontSize: 16, color: COLORS.text, letterSpacing: '-0.2px' }}>{now.title}</strong>
        <span style={{ fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.5 }}>{now.detail}</span>
      </div>
      {button}
      <button type="button" className="tm-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: '4px 0', color: COLORS.textSecondary, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
        {open ? '챙기는 순서 접기 ▴' : '챙기는 순서 보기 ▾'}
      </button>
      {open && (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {steps.map((s, i) => (
            <li key={s.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <span aria-hidden style={{
                width: 22, height: 22, flexShrink: 0, borderRadius: 999, fontSize: 12, fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: s.done ? COLORS.primary : COLORS.fill, color: s.done ? '#FFFFFF' : COLORS.textSecondary,
              }}>{s.done ? '✓' : i + 1}</span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: COLORS.text }}>
                  {s.label}<span className="sr-only">{s.done ? ' (끝남)' : ' (남음)'}</span>
                </span>
                <span style={{ fontSize: 12, color: COLORS.textSecondary }}>{s.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
