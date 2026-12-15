import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AgentBoard as Board, AgentConfirm } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 해피 진행표 — 모임장에게만(PLANNING_happy-agent.md). 확인할 일 → 한 일 → 할 일 → 기억 순.
 * 보내는 일은 확인 카드에서 미리 본 글 그대로, 한 번 더 확인한 뒤에만 보낸다.
 */
export default function AgentBoard({ gatheringId, onEntrusted }: { gatheringId: number; onEntrusted?: (on: boolean) => void }) {
  const navigate = useNavigate();
  const [board, setBoard] = useState<Board | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const apply = useCallback((b: Board) => {
    setBoard(b);
    onEntrusted?.(b.entrusted && b.status !== 'DONE');
  }, [onEntrusted]);

  useEffect(() => {
    let alive = true;
    gatheringApi.getAgent(gatheringId).then((b) => { if (alive) apply(b); }).catch(() => {});
    return () => { alive = false; };
  }, [gatheringId, apply]);

  if (!board) return null;

  if (!board.entrusted) {
    if (!board.canEntrust) return null;
    const entrust = async () => {
      const ok = await confirmDialog({
        title: '이 모임을 해피에게 맡길까요?',
        message: '해피가 마감 전 한 번 더 알리기·전날 안내를 알아서 하고, 처음 알리기·끝난 뒤 인사는 물어보고 보내요. 언제든 멈출 수 있어요.',
        confirmLabel: '맡기기',
      });
      if (!ok) return;
      setBusy('entrust');
      try {
        apply(await gatheringApi.entrustAgent(gatheringId, { auto: { recruitAgain: true, dayBefore: true } }));
        toast('해피에게 맡겼어요.');
      } catch (e) {
        toast(apiErrorMessage(e, '맡기지 못했어요.'), { kind: 'error' });
      } finally { setBusy(null); }
    };
    return (
      <Box>
        <p style={text}>알리기·전날 안내·끝난 뒤 인사를 해피에게 맡기면, 사람은 확인만 하면 돼요.</p>
        <div style={row}>
          <button type="button" className="hp-btn" onClick={entrust} disabled={busy === 'entrust'} style={primaryBtn}>이 모임을 해피에게 맡기기</button>
        </div>
      </Box>
    );
  }

  const act = async (c: AgentConfirm, action: 'DO' | 'SKIP') => {
    if (action === 'DO' && c.step !== 'NEXT') {
      const ok = await confirmDialog({
        title: c.recipientCount ? `${c.recipientCount}명에게 보낼까요?` : '보낼까요?',
        message: c.preview,
        confirmLabel: '보내기',
      });
      if (!ok) return;
    }
    setBusy(c.step);
    try {
      const r = await gatheringApi.confirmAgent(gatheringId, { step: c.step, action });
      apply(r.board);
      if (r.link) { navigate(r.link); return; }
      toast(action === 'SKIP' ? '이번 일은 넘겼어요.' : r.sent ? `${r.sent}명에게 보냈어요.` : '보낼 사람이 없어 넘겼어요.');
    } catch (e) {
      toast(apiErrorMessage(e, '처리하지 못했어요. 새로 고친 뒤 다시 해 주세요.'), { kind: 'error' });
    } finally { setBusy(null); }
  };

  const setStatus = async (status: 'ACTIVE' | 'PAUSED') => {
    setBusy('status');
    try {
      apply(await gatheringApi.updateAgent(gatheringId, { status }));
      toast(status === 'PAUSED' ? '해피를 멈췄어요. 보내던 일은 모두 멈춰요.' : '해피가 다시 맡아요.');
    } catch (e) {
      toast(apiErrorMessage(e, '바꾸지 못했어요.'), { kind: 'error' });
    } finally { setBusy(null); }
  };

  const toggleAuto = async (key: 'recruitAgain' | 'dayBefore') => {
    setBusy(key);
    try {
      apply(await gatheringApi.updateAgent(gatheringId, { auto: { [key]: !board.auto[key] } }));
    } catch (e) {
      toast(apiErrorMessage(e, '바꾸지 못했어요.'), { kind: 'error' });
    } finally { setBusy(null); }
  };

  const statusLabel = board.status === 'DONE' ? '다 했어요' : board.status === 'PAUSED' ? '멈춤' : '맡아서 하는 중';

  return (
    <Box>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: COLORS.text, flex: 1, minWidth: 0 }}>
          해피가 맡은 일 <span style={{ fontWeight: 600, color: COLORS.textSecondary }}>· {statusLabel}</span>
        </h3>
        {board.status !== 'DONE' && (
          <button type="button" className="hp-ghost" disabled={busy === 'status'} onClick={() => setStatus(board.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED')}
            style={{ ...ghostBtn, minHeight: 36, fontSize: 13 }}>
            {board.status === 'PAUSED' ? '다시 맡기기' : '멈추기'}
          </button>
        )}
      </div>
      {board.goal && <p style={{ ...muted, marginTop: 4 }}>“{board.goal}”</p>}
      {board.stoppedReason && <p role="alert" style={{ ...text, color: COLORS.dangerText, marginTop: 8 }}>{board.stoppedReason}</p>}
      {board.status === 'PAUSED' && !board.stoppedReason && (
        <p style={{ ...muted, marginTop: 8 }}>멈춰 있는 동안은 아무것도 보내지 않아요. 다시 맡기면 이어서 해요.</p>
      )}

      {board.confirms.length > 0 && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          <SectionTitle>확인해 주세요 {board.confirms.length}</SectionTitle>
          {board.confirms.map((c) => (
            <div key={c.step} style={{ padding: 12, borderRadius: 12, background: COLORS.fill }}>
              <p style={{ ...text, fontWeight: 700 }}>{c.title}</p>
              <p style={{ ...muted, marginTop: 4, whiteSpace: 'pre-line' }}>{c.preview}</p>
              <div style={row}>
                <button type="button" className="hp-btn" disabled={!!busy} onClick={() => act(c, 'DO')} style={primaryBtn}>{c.actionLabel}</button>
                <button type="button" className="hp-ghost" disabled={!!busy} onClick={() => act(c, 'SKIP')} style={ghostBtn}>안 할래요</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {board.done.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <SectionTitle>한 일</SectionTitle>
          <ul style={list}>
            {board.done.map((d, i) => (
              <li key={`${d.step}-${i}`} style={item}>
                <span aria-hidden="true" style={{ color: COLORS.successText, fontWeight: 800 }}>✓</span>
                <span style={{ flex: 1, minWidth: 0 }}>{d.text}{d.automatic && <span style={tag}>알아서</span>}</span>
                <span style={{ fontSize: 12, color: COLORS.textMuted, flexShrink: 0 }}>{d.at}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {board.todo.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <SectionTitle>할 일</SectionTitle>
          <ul style={list}>
            {board.todo.map((t) => {
              const key = t.step === 'RECRUIT_AGAIN' ? 'recruitAgain' : t.step === 'DAY_BEFORE' ? 'dayBefore' : null;
              return (
                <li key={t.step} style={item}>
                  <span aria-hidden="true" style={{ color: COLORS.textMuted }}>○</span>
                  <span style={{ flex: 1, minWidth: 0 }}>{t.label} <span style={{ fontSize: 12, color: COLORS.textMuted }}>· {t.when}</span></span>
                  {key ? (
                    <button type="button" className="hp-ghost" aria-pressed={board.auto[key]} disabled={busy === key} onClick={() => toggleAuto(key)}
                      title="누르면 알아서 하기 ↔ 물어보기" style={{ ...modeChip, background: board.auto[key] ? COLORS.text : COLORS.surface, color: board.auto[key] ? COLORS.surface : COLORS.text }}>
                      {board.auto[key] ? '알아서' : '물어봐요'}
                    </button>
                  ) : (
                    <span style={{ ...modeChip, background: COLORS.surface, color: COLORS.textSecondary }}>{t.mode === 'AUTO' ? '알아서' : '물어봐요'}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {(board.questionCount > 0 || board.memory.length > 0) && (
        <p style={{ ...muted, marginTop: 12 }}>
          {board.questionCount > 0 && <>해피가 몰라 넘긴 질문 {board.questionCount}개는 알림에 있어요. 모임 정보에 적어 두면 다음부터 해피가 답해요. </>}
          {board.memory.length > 0 && <>기억 · {board.memory.join(' · ')}</>}
        </p>
      )}
    </Box>
  );
}

function Box({ children }: { children: React.ReactNode }) {
  return (
    <div className="hp-card" style={{ padding: 16, borderRadius: 16, border: `1px solid ${COLORS.text}`, background: COLORS.surface, marginBottom: 10 }}>
      {children}
    </div>
  );
}
function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 800, color: COLORS.textSecondary, letterSpacing: 0.2 }}>{children}</p>;
}

const text: React.CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.6, color: COLORS.text };
const muted: React.CSSProperties = { margin: 0, fontSize: 13, lineHeight: 1.5, color: COLORS.textSecondary };
const row: React.CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 };
const list: React.CSSProperties = { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 };
const item: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: COLORS.text };
const tag: React.CSSProperties = { marginLeft: 6, fontSize: 11, fontWeight: 700, padding: '1px 7px', borderRadius: 999, background: COLORS.fill, color: COLORS.textSecondary };
const primaryBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: COLORS.surface,
  fontSize: 14, fontWeight: 700, cursor: 'pointer',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
  fontSize: 14, fontWeight: 600, cursor: 'pointer',
};
const modeChip: React.CSSProperties = {
  minHeight: 32, minWidth: 72, padding: '0 10px', borderRadius: 999, border: `1px solid ${COLORS.border}`, fontSize: 12, fontWeight: 700, cursor: 'pointer', flexShrink: 0,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
