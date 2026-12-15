import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AgentAuto, AgentPlanResult } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import BottomSheet from '../common/BottomSheet';
import { toast } from '../../utils/toast';
import Stepper from '../common/Stepper';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 해피에게 맡기기 — 모임 목록 맨 위 한 줄(PLANNING_happy-agent.md, 메타 Muse 참고).
 * 한 줄 → 계획(규칙, 저장 안 함) → 고칠 칸만 고치고 "맡기기" → 모임이 열리고 진행표로 간다.
 */
const EXAMPLES = ['다음 주 토요일 한강 야경 6명', '이번 주 일요일 오후 3시 서울숲 인물 스냅 4명'];
const GUESS_LABEL: Record<string, string> = { date: '날짜', time: '시각', location: '장소', count: '인원' };
const HOUR = 3_600_000;

/** "2027-04-03T19:00:00" ↔ datetime-local "2027-04-03T19:00" */
const toInput = (s: string) => s.slice(0, 16);
const fromInput = (s: string) => (s.length === 16 ? `${s}:00` : s);
const shift = (s: string, ms: number) => new Date(new Date(`${s}Z`).getTime() + ms).toISOString().slice(0, 19);
function whenLabel(s: string) {
  const d = new Date(`${s}Z`);
  const wd = ['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${wd}) ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export default function AgentEntrust() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<AgentPlanResult | null>(null);
  const [goal, setGoal] = useState('');
  const [draft, setDraft] = useState<AgentPlanResult['draft'] | null>(null);
  const [auto, setAuto] = useState<AgentAuto>({ recruitAgain: true, dayBefore: true });
  const [saving, setSaving] = useState(false);
  const [locError, setLocError] = useState(false);
  const locRef = useRef<HTMLInputElement>(null);

  const makePlan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const t = text.trim();
    if (t.length < 2) { toast('하고 싶은 모임을 한 줄로 적어 주세요.', { kind: 'error' }); return; }
    setBusy(true);
    try {
      const p = await gatheringApi.agentPlan(t);
      setPlan(p); setGoal(t); setDraft(p.draft); setAuto({ recruitAgain: true, dayBefore: true }); setLocError(false);
    } catch (err) {
      toast(apiErrorMessage(err, '계획을 만들지 못했어요. 잠시 후 다시 해 주세요.'), { kind: 'error' });
    } finally { setBusy(false); }
  };

  const setStart = (v: string) => {
    if (!draft || !v) return;
    const next = fromInput(v);
    const delta = new Date(`${next}Z`).getTime() - new Date(`${draft.startDateTime}Z`).getTime();
    // 시작을 옮기면 끝·모집 마감도 같은 만큼 옮긴다
    setDraft({ ...draft, startDateTime: next, endDateTime: shift(draft.endDateTime, delta), recruitmentEndDateTime: shift(draft.recruitmentEndDateTime, delta),
      guessed: draft.guessed.filter((g) => g !== 'date' && g !== 'time') });
  };

  const entrust = async () => {
    if (!draft) return;
    // 장소가 비면 알림 대신 그 칸을 바로 짚어 준다(시트 안에서 어디를 고쳐야 할지 보이게)
    if (!draft.location.trim()) { setLocError(true); locRef.current?.focus(); return; }
    setSaving(true);
    try {
      const { guessed: _g, missing: _m, ...rest } = draft;
      const r = await gatheringApi.agentStart({ goal, draft: { ...rest, location: rest.location.trim(), title: rest.title.trim() || `${rest.location.trim()} 출사` }, auto });
      toast('해피에게 맡겼어요. 첫 알림만 확인해 주세요.');
      setPlan(null);
      navigate(`/gatherings/${r.gatheringId}?tab=story`);
    } catch (err) {
      toast(apiErrorMessage(err, '맡기지 못했어요. 잠시 후 다시 해 주세요.'), { kind: 'error' });
    } finally { setSaving(false); }
  };

  const guess = (k: string) => draft?.guessed.includes(k as never) ? <span style={guessChip}>해피가 짐작</span> : null;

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
      <form onSubmit={makePlan} style={{ display: 'flex', gap: 8 }}>
        <label htmlFor="agent-goal" className="sr-only">하고 싶은 모임</label>
        <input id="agent-goal" className="ae-in" value={text} onChange={(e) => setText(e.target.value)} maxLength={200}
          placeholder="예) 다음 주 토요일 한강 야경 6명" autoComplete="off"
          style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 14px', borderRadius: 12, border: `1px solid ${COLORS.border}`, fontSize: 15, background: COLORS.fill, color: COLORS.text }} />
        <button type="submit" className="ae-btn" disabled={busy} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>{busy ? '읽는 중' : '계획 보기'}</button>
      </form>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        {EXAMPLES.map((ex) => (
          <button key={ex} type="button" className="ae-chip" onClick={() => setText(ex)} style={chip}>{ex}</button>
        ))}
      </div>

      {plan && draft && (
        <BottomSheet title="해피의 계획" onClose={() => setPlan(null)} maxWidth={520} footer={(
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '12px 20px 16px', borderTop: `1px solid ${COLORS.border}` }}>
            <button type="button" onClick={() => setPlan(null)} style={ghostBtn}>취소</button>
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
      )}
    </section>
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

const avatar: React.CSSProperties = {
  width: 32, height: 32, borderRadius: '50%', background: COLORS.text, color: COLORS.surface,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800, flexShrink: 0,
};
const primaryBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: COLORS.surface,
  fontSize: 14, fontWeight: 700, cursor: 'pointer', flexShrink: 0, transition: 'background .12s',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
  fontSize: 14, fontWeight: 600, cursor: 'pointer',
};
const chip: React.CSSProperties = {
  minHeight: 32, padding: '0 12px', borderRadius: 999, border: 'none', background: COLORS.fill, color: COLORS.textSecondary, fontSize: 12, cursor: 'pointer',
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
