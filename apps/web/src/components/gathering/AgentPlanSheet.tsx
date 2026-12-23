import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AgentAuto, AgentPlanResult } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import BottomSheet from '../common/BottomSheet';
import { toast } from '../../utils/toast';
import Stepper from '../common/Stepper';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 해피의 계획 시트 — 맡기기 초안의 칸을 고치고 "맡기기"로 모임을 연다(PLANNING_happy-agent.md).
 * 해피와 대화(HappyChatPage)의 "고치기"·"이대로 열기"(장소가 비었을 때)가 연다.
 */

/** "2027-04-03T19:00:00" ↔ datetime-local "2027-04-03T19:00" */
const toInput = (s: string) => s.slice(0, 16);
const fromInput = (s: string) => (s.length === 16 ? `${s}:00` : s);
const shift = (s: string, ms: number) => new Date(new Date(`${s}Z`).getTime() + ms).toISOString().slice(0, 19);
export function whenLabel(s: string) {
  const d = new Date(`${s}Z`);
  const wd = ['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${wd}) ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}


export function draftForStart(draft: AgentPlanResult['draft']) {
  const { guessed: _g, missing: _m, ...rest } = draft;
  return { ...rest, location: rest.location.trim(), title: rest.title.trim() || `${rest.location.trim()} 출사` };
}

export default function AgentPlanSheet({ plan, goal, onClose, focusLocation = false }: {
  plan: AgentPlanResult; goal: string; onClose: () => void; focusLocation?: boolean;
}) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<AgentPlanResult['draft']>(plan.draft);
  const [auto, setAuto] = useState<AgentAuto>({ recruitAgain: true, dayBefore: true });
  const [saving, setSaving] = useState(false);
  const [locError, setLocError] = useState(focusLocation);
  const locRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focusLocation) locRef.current?.focus(); }, [focusLocation]);

  const setStart = (v: string) => {
    if (!v) return;
    const next = fromInput(v);
    const delta = new Date(`${next}Z`).getTime() - new Date(`${draft.startDateTime}Z`).getTime();
    // 시작을 옮기면 끝·모집 마감도 같은 만큼 옮긴다
    setDraft({ ...draft, startDateTime: next, endDateTime: shift(draft.endDateTime, delta), recruitmentEndDateTime: shift(draft.recruitmentEndDateTime, delta),
      guessed: draft.guessed.filter((g) => g !== 'date' && g !== 'time') });
  };

  const entrust = async () => {
    // 장소가 비면 알림 대신 그 칸을 바로 짚어 준다(시트 안에서 어디를 고쳐야 할지 보이게)
    if (!draft.location.trim()) { setLocError(true); locRef.current?.focus(); return; }
    setSaving(true);
    try {
      const r = await gatheringApi.agentStart({ goal, draft: draftForStart(draft), auto });
      toast('해피에게 맡겼어요. 첫 알림만 확인해 주세요.');
      onClose();
      navigate(`/gatherings/${r.gatheringId}?tab=story`);
    } catch (err) {
      toast(apiErrorMessage(err, '맡기지 못했어요. 잠시 후 다시 해 주세요.'), { kind: 'error' });
    } finally { setSaving(false); }
  };

  const guess = (k: string) => draft.guessed.includes(k as never) ? <span style={guessChip}>해피가 짐작</span> : null;

  return (
    <>
      <style>{`.ae-in:focus-visible, .ae-btn:focus-visible, .ae-chip:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .ae-btn:hover:not(:disabled) { background: ${COLORS.accent}; } .ae-chip:hover { background: ${COLORS.border}; }`}</style>
        <BottomSheet title="해피의 계획" onClose={onClose} maxWidth={520} footer={(
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '12px 20px 16px', borderTop: `1px solid ${COLORS.border}` }}>
            <button type="button" onClick={onClose} style={ghostBtn}>취소</button>
            <button type="button" className="ae-btn" onClick={entrust} disabled={saving} style={{ ...primaryBtn, opacity: saving ? 0.6 : 1 }}>
              {saving ? '여는 중' : '맡기기'}
            </button>
          </div>
        )}>
          <div style={{ padding: '4px 20px 16px' }}>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: COLORS.textSecondary }}>“{goal}”</p>
          {plan.questions.length > 0 && (
            <div role="note" style={{ padding: 12, borderRadius: 12, background: COLORS.fill, marginBottom: 12, fontSize: 14, color: COLORS.text, fontWeight: 600 }}>
              먼저 물어볼게요 · {plan.questions.join(' ')}
            </div>
          )}
          <div style={{ display: 'grid', gap: 10 }}>
            <Field label="제목" htmlFor="ag-title">
              <input id="ag-title" className="ae-in" value={draft.title} maxLength={60} onChange={(e) => setDraft({ ...draft, title: e.target.value })} style={input} />
            </Field>
            <Field label={<>장소 {guess('location')}</>} htmlFor="ag-loc">
              <input id="ag-loc" ref={locRef} className="ae-in" value={draft.location} maxLength={60} placeholder="예) 반포 한강공원"
                aria-invalid={locError || undefined} aria-describedby={locError ? 'ag-loc-err' : undefined}
                onChange={(e) => { setLocError(false); setDraft({ ...draft, location: e.target.value, guessed: draft.guessed.filter((g) => g !== 'location') }); }}
                style={{ ...input, ...(locError ? { borderColor: COLORS.dangerText } : null) }} />
              {locError && <span id="ag-loc-err" role="alert" style={{ fontSize: 13, color: COLORS.dangerText }}>어디서 모일지 적어 주세요.</span>}
            </Field>
            <Field label={<>시작 {guess('date') ?? guess('time')}</>} htmlFor="ag-start">
              <input id="ag-start" className="ae-in" type="datetime-local" value={toInput(draft.startDateTime)} onChange={(e) => setStart(e.target.value)} style={input} />
            </Field>
            <Field label={<>인원 {guess('count')}</>} htmlFor="ag-max">
              <Stepper id="ag-max" value={draft.maxParticipants} min={2} max={100} unit="명" ariaLabel="인원"
                onChange={(v) => {
                  const max = Math.max(2, Math.min(100, Number(v) || 2));
                  // 최소 인원은 정원을 넘지 않게(서버가 400으로 막는다)
                  setDraft({ ...draft, maxParticipants: max, minParticipants: draft.minParticipants == null ? null : Math.min(draft.minParticipants, max),
                    guessed: draft.guessed.filter((g) => g !== 'count') });
                }} />
            </Field>
            <p style={{ margin: 0, fontSize: 13, color: COLORS.textSecondary }}>
              {whenLabel(draft.endDateTime).slice(-5)}에 끝나고, 모집은 {whenLabel(draft.recruitmentEndDateTime)}에 마감해요.
              {draft.minParticipants != null && <> {draft.minParticipants}명 이상 모이면 진행해요.</>}
            </p>
          </div>

          <h3 style={{ margin: '18px 0 8px', fontSize: 14, fontWeight: 800, color: COLORS.text }}>해피가 할 일</h3>
          <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
            {plan.steps.map((s) => {
              const key = s.key === 'RECRUIT_AGAIN' ? 'recruitAgain' : s.key === 'DAY_BEFORE' ? 'dayBefore' : null;
              const mode = key ? (auto[key] ? 'AUTO' : 'ASK') : s.mode;
              return (
                <li key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: COLORS.text }}>
                  <span style={{ flex: 1, minWidth: 0 }}>{s.label} <span style={{ color: COLORS.textMuted, fontSize: 12 }}>· {s.when}</span></span>
                  {key ? (
                    <button type="button" className="ae-chip" aria-pressed={auto[key]} onClick={() => setAuto({ ...auto, [key]: !auto[key] })}
                      style={{ ...modeChip, background: mode === 'AUTO' ? COLORS.text : COLORS.fill, color: mode === 'AUTO' ? COLORS.surface : COLORS.text }}>
                      {mode === 'AUTO' ? '알아서' : '물어봐요'}
                    </button>
                  ) : (
                    <span style={{ ...modeChip, background: COLORS.fill, color: COLORS.textSecondary, cursor: 'default' }}>
                      {mode === 'DONE' ? '바로' : mode === 'AUTO' ? '알아서' : '물어봐요'}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <p style={{ margin: '10px 0 0', fontSize: 12, lineHeight: 1.5, color: COLORS.textMuted }}>
            밖으로 보내는 글은 “해피가 대신 보냄”을 붙이고, 밤 10시~아침 8시엔 알아서 보내지 않아요. 진행표에서 언제든 멈출 수 있어요.
          </p>
          {plan.memory.length > 0 && (
            <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textSecondary }}>기억 · {plan.memory.join(' · ')}</p>
          )}
          </div>
        </BottomSheet>
    </>
  );
}

function Field({ label, htmlFor, children }: { label: React.ReactNode; htmlFor: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <label htmlFor={htmlFor} style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, display: 'flex', alignItems: 'center', gap: 6 }}>{label}</label>
      {children}
    </div>
  );
}

const primaryBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: COLORS.surface,
  fontSize: 14, fontWeight: 700, cursor: 'pointer', flexShrink: 0, transition: 'background .12s',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
  fontSize: 14, fontWeight: 600, cursor: 'pointer',
};
const modeChip: React.CSSProperties = {
  minHeight: 32, minWidth: 72, padding: '0 10px', borderRadius: 999, border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', flexShrink: 0,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
};
const guessChip: React.CSSProperties = {
  fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: COLORS.fill, color: COLORS.textSecondary,
};
const input: React.CSSProperties = {
  width: '100%', minHeight: 44, padding: '0 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, fontSize: 15, color: COLORS.text, background: COLORS.surface, boxSizing: 'border-box',
};
