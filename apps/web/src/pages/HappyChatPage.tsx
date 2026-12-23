import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { AgentPlanResult, HappyChatIntent, HappyChatItem } from '@happiness/api-contract';
import { COLORS } from '../constants/colors';
import gatheringApi from '../services/gatheringApi';
import { useAuth } from '../contexts/AuthContext';
import AgentPlanSheet, { draftForStart, whenLabel } from '../components/gathering/AgentPlanSheet';
import { toast } from '../utils/toast';
import { apiErrorMessage } from '../utils/errorMessage';

/**
 * 해피와 대화 — 해피 AI 비서 A안(DESIGN_PROMPT_happy-chat.md).
 * 한 마디 → 서버가 갈래를 고르고 계획·모임 목록을 돌려준다. 여는 일은 사람이 누른다.
 * 2026-12-24부터 서버가 AI로 말을 읽을 수 있다(source AI) — 여러 일을 한 번에(tasks), 장소를 못 정하면 후보(plan.placeIdeas).
 * 대화는 서버에 남기지 않는다 — 이 브라우저 탭(sessionStorage)에만 회원별 최근 30개.
 */
type Msg =
  | { id: number; from: 'me'; text: string }
  | { id: number; from: 'happy'; text: string; plan?: AgentPlanResult | null; goal?: string; items?: HappyChatItem[]; opened?: number;
      tasks?: HappyChatIntent[]; source?: 'AI' | 'RULE' };

const TASK_LABEL: Record<HappyChatIntent, string> = {
  OPEN: '모임 열기', OPEN_ASK: '모임 열기', STATUS: '할 일 확인', DATE_POLL: '다음 날짜 묻기', INSTA: '인스타 글', HELP: '도움말',
};

const CHIPS = ['모임 열기', '할 일 확인', '다음 날짜 묻기', '인스타 글 써줘'];
const GREETING = '안녕하세요, 해피예요. 한 줄로 모임을 열고 끝까지 챙기고, 확인할 일을 모아 드리고, 다음 날짜를 묻고, 출사 사진으로 인스타 글도 만들어요.';
const MAX_KEEP = 30;
const storeKey = (id?: number) => `happy_chat_${id ?? 'guest'}`;

function load(key: string): Msg[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(key) || '[]');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

export default function HappyChatPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const key = storeKey(user?.id);
  const [msgs, setMsgs] = useState<Msg[]>(() => load(key));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<{ msgId: number; plan: AgentPlanResult; goal: string; focusLocation: boolean } | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const seq = useRef(Date.now());
  const sentQ = useRef(false);

  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(msgs.slice(-MAX_KEEP))); } catch { /* 저장 못 해도 대화는 된다 */ }
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, key]);

  const send = async (raw: string) => {
    const t = raw.trim();
    if (!t || busy) return;
    const me: Msg = { id: ++seq.current, from: 'me', text: t };
    setMsgs((m) => [...m, me]);
    setText('');
    setBusy(true);
    try {
      const r = await gatheringApi.agentChat(t);
      setMsgs((m) => [...m, { id: ++seq.current, from: 'happy', text: r.reply, plan: r.plan, goal: t, items: r.items, tasks: r.tasks, source: r.source }]);
    } catch (err) {
      setMsgs((m) => [...m, { id: ++seq.current, from: 'happy', text: apiErrorMessage(err, '지금은 답하기 어려워요. 잠시 후 다시 말해 주세요.') }]);
    } finally { setBusy(false); }
  };

  // 모임 목록 카드에서 쓴 말(?q=)은 들어오자마자 보낸다(한 번만)
  useEffect(() => {
    const q = params.get('q');
    if (q && !sentQ.current) {
      sentQ.current = true;
      setParams({}, { replace: true });
      send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openNow = async (m: Extract<Msg, { from: 'happy' }>) => {
    if (!m.plan || !m.goal) return;
    if (!m.plan.draft.location.trim()) { setSheet({ msgId: m.id, plan: m.plan, goal: m.goal, focusLocation: true }); return; }
    setOpening(m.id);
    try {
      const r = await gatheringApi.agentStart({ goal: m.goal, draft: draftForStart(m.plan.draft), auto: { recruitAgain: true, dayBefore: true } });
      setMsgs((list) => list.map((x) => (x.id === m.id && x.from === 'happy' ? { ...x, opened: r.gatheringId } : x)));
      toast('모임을 열고 해피에게 맡겼어요.');
      navigate(`/gatherings/${r.gatheringId}?tab=story`);
    } catch (err) {
      toast(apiErrorMessage(err, '모임을 열지 못했어요. 잠시 후 다시 해 주세요.'), { kind: 'error' });
    } finally { setOpening(null); }
  };

  // AI가 낸 장소 후보를 고르면 그 메시지의 초안 장소로(해피가 짐작한 칸으로 표시)
  const pickPlace = (msgId: number, place: string) => {
    setMsgs((list) => list.map((x) => {
      if (x.id !== msgId || x.from !== 'happy' || !x.plan) return x;
      const d = x.plan.draft;
      const guessed = d.guessed.includes('location' as never) ? d.guessed : [...d.guessed, 'location' as never];
      const draft = { ...d, location: place, title: `${place} ${d.title}`.trim(), guessed, missing: d.missing.filter((k) => k !== ('location' as never)) };
      return { ...x, plan: { ...x.plan, draft, questions: [], placeIdeas: [] } };
    }));
  };

  const clear = () => { setMsgs([]); try { sessionStorage.removeItem(key); } catch { /* 무시 */ } };

  return (
    <div style={{ height: 'var(--app-vh)', display: 'flex', flexDirection: 'column', background: COLORS.bg }}>
      <style>{`.hc-btn:focus-visible, .hc-chip:focus-visible, .hc-in:focus-visible, .hc-link:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .hc-chip:hover { background: ${COLORS.border}; } .hc-card:hover { background: ${COLORS.fill}; }
        @keyframes hcIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        .hc-msg { animation: hcIn .18s ease-out both; }
        @media (prefers-reduced-motion: reduce) { .hc-msg { animation: none; } }`}</style>
      <header style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', paddingTop: 'calc(10px + env(safe-area-inset-top, 0px))',
        background: COLORS.surface, borderBottom: `1px solid ${COLORS.border}`, flexShrink: 0,
      }}>
        <button type="button" className="hc-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/gatherings'))}
          aria-label="뒤로" style={iconBtn}>‹</button>
        <span aria-hidden="true" style={avatar}>해</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: COLORS.text }}>해피</h1>
          <p style={{ margin: 0, fontSize: 12, color: COLORS.textMuted }}>말한 내용은 저장하지 않아요</p>
        </div>
        {msgs.length > 0 && <button type="button" className="hc-btn" onClick={clear} style={textBtn}>새 대화</button>}
      </header>

      <div ref={listRef} role="log" aria-live="polite" aria-label="해피와 나눈 대화"
        style={{ flex: 1, overflowY: 'auto', padding: '16px 12px 8px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ maxWidth: 640, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <HappyBubble text={GREETING} />
          {msgs.map((m) => (m.from === 'me' ? (
            <div key={m.id} className="hc-msg" style={{ alignSelf: 'flex-end', maxWidth: '82%', padding: '10px 14px', borderRadius: '18px 18px 4px 18px',
              background: COLORS.text, color: COLORS.surface, fontSize: 15, lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</div>
          ) : (
            <div key={m.id} className="hc-msg" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <HappyBubble text={m.text} />
              {m.tasks && m.tasks.length > 1 && (
                <p style={understood}>해피가 이해한 일 · {m.tasks.map((t, i) => `${i + 1}. ${TASK_LABEL[t]}`).join('  ')}</p>
              )}
              {m.plan && (
                <PlanCard plan={m.plan} opened={m.opened} busy={opening === m.id} ai={m.source === 'AI'} onPickPlace={(p) => pickPlace(m.id, p)}
                  onOpen={() => openNow(m)} onEdit={() => setSheet({ msgId: m.id, plan: m.plan!, goal: m.goal || '', focusLocation: false })} />
              )}
              {m.items && m.items.length > 0 && (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6, maxWidth: 420 }}>
                  {m.items.map((it) => (
                    <li key={`${it.gatheringId}-${it.href}`}>
                      <Link to={it.href} className="hc-card hc-link" style={itemCard}>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: COLORS.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
                          <span style={{ display: 'block', fontSize: 12, color: COLORS.textSecondary, marginTop: 2 }}>{it.detail}</span>
                        </span>
                        <span style={actionPill}>{it.action}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )))}
          {busy && <HappyBubble text="생각하는 중…" muted />}
        </div>
      </div>

      <div style={{ flexShrink: 0, background: COLORS.surface, borderTop: `1px solid ${COLORS.border}`, padding: '8px 12px', paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))' }}>
        <div style={{ maxWidth: 640, margin: '0 auto' }}>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none' }}>
            {CHIPS.map((c) => (
              <button key={c} type="button" className="hc-chip" disabled={busy} onClick={() => send(c)} style={chip}>{c}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} style={{ display: 'flex', gap: 8 }}>
            <label htmlFor="happy-input" className="sr-only">해피에게 할 말</label>
            <input id="happy-input" className="hc-in" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off"
              placeholder="예) 다음 주 토요일 성수동 출사 6명 모아줘"
              style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 14px', borderRadius: 999, border: `1px solid ${COLORS.border}`, fontSize: 15, background: COLORS.fill, color: COLORS.text }} />
            <button type="submit" className="hc-btn" disabled={busy || !text.trim()} style={{ ...sendBtn, opacity: busy || !text.trim() ? 0.5 : 1 }}>보내기</button>
          </form>
        </div>
      </div>

      {sheet && (
        <AgentPlanSheet plan={sheet.plan} goal={sheet.goal} focusLocation={sheet.focusLocation} onClose={() => setSheet(null)} />
      )}
    </div>
  );
}

function HappyBubble({ text, muted = false }: { text: string; muted?: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', maxWidth: '88%' }}>
      <span aria-hidden="true" style={{ ...avatar, width: 26, height: 26, fontSize: 12 }}>해</span>
      <div style={{ padding: '10px 14px', borderRadius: '18px 18px 18px 4px', background: COLORS.surface, border: `1px solid ${COLORS.border}`,
        color: muted ? COLORS.textMuted : COLORS.text, fontSize: 15, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</div>
    </div>
  );
}

function PlanCard({ plan, opened, busy, ai, onPickPlace, onOpen, onEdit }: {
  plan: AgentPlanResult; opened?: number; busy: boolean; ai: boolean; onPickPlace: (place: string) => void; onOpen: () => void; onEdit: () => void;
}) {
  const d = plan.draft;
  const ideas = !d.location.trim() && !opened ? (plan.placeIdeas || []) : [];
  const guessed = (k: string) => d.guessed.includes(k as never);
  const rows: [string, string, boolean][] = [
    ['언제', whenLabel(d.startDateTime), guessed('date') || guessed('time')],
    ['어디서', d.location.trim() || '장소를 정해 주세요', guessed('location') || !d.location.trim()],
    ['몇 명', `${d.maxParticipants}명${d.minParticipants != null ? ` (${d.minParticipants}명 이상이면 진행)` : ''}`, guessed('count')],
    ['모집 마감', whenLabel(d.recruitmentEndDateTime), false],
  ];
  const auto = plan.steps.filter((s) => s.mode === 'AUTO').slice(0, 3);
  return (
    <section aria-label="모임 초안" style={{ marginLeft: 34, maxWidth: 420, border: `1px solid ${COLORS.border}`, borderRadius: 16, background: COLORS.surface, padding: 14 }}>
      <p style={{ margin: '0 0 2px', fontSize: 12, fontWeight: 700, color: COLORS.textMuted }}>모임 초안</p>
      <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800, color: COLORS.text, overflowWrap: 'anywhere' }}>{d.title || `${d.location || '새'} 출사`}</h2>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', fontSize: 14 }}>
        {rows.map(([k, v, g]) => (
          <React.Fragment key={k}>
            <dt style={{ color: COLORS.textSecondary }}>{k}</dt>
            <dd style={{ margin: 0, color: COLORS.text, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              {v}{g && <span style={guessChip}>해피가 짐작</span>}
            </dd>
          </React.Fragment>
        ))}
      </dl>
      {ideas.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <p style={{ margin: '0 0 6px', fontSize: 12, color: COLORS.textSecondary }}>장소 후보 · 해피가 골랐어요, 가 보기 전에 확인해 주세요</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {ideas.map((p) => (
              <button key={p} type="button" className="hc-chip" onClick={() => onPickPlace(p)} style={chip}>{p}</button>
            ))}
          </div>
        </div>
      )}
      {auto.length > 0 && (
        <p style={{ margin: '10px 0 0', fontSize: 12, lineHeight: 1.5, color: COLORS.textSecondary }}>
          해피가 알아서 · {auto.map((s) => s.label).join(' · ')}
        </p>
      )}
      {ai && !opened && (
        <p style={{ margin: '8px 0 0', fontSize: 11, color: COLORS.textMuted }}>AI가 말을 읽고 세운 계획이에요. 열기 전에 칸을 확인해 주세요.</p>
      )}
      {opened ? (
        <Link to={`/gatherings/${opened}?tab=story`} className="hc-link" style={{ ...sendBtn, marginTop: 12, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>연 모임 보기</Link>
      ) : (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="hc-btn" onClick={onOpen} disabled={busy} style={{ ...sendBtn, flex: 1, opacity: busy ? 0.6 : 1 }}>{busy ? '여는 중' : '이대로 열기'}</button>
          <button type="button" className="hc-btn" onClick={onEdit} style={ghostBtn}>고치기</button>
        </div>
      )}
    </section>
  );
}

const avatar: React.CSSProperties = {
  width: 32, height: 32, borderRadius: '50%', background: COLORS.text, color: COLORS.surface,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800, flexShrink: 0,
};
const iconBtn: React.CSSProperties = {
  width: 40, height: 40, borderRadius: '50%', border: 'none', background: 'transparent', color: COLORS.text, fontSize: 28, lineHeight: 1, cursor: 'pointer', flexShrink: 0,
};
const textBtn: React.CSSProperties = {
  minHeight: 36, padding: '0 12px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.textSecondary, fontSize: 13, cursor: 'pointer', flexShrink: 0,
};
const chip: React.CSSProperties = {
  minHeight: 34, padding: '0 12px', borderRadius: 999, border: 'none', background: COLORS.fill, color: COLORS.text, fontSize: 13, fontWeight: 600,
  cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap',
};
const sendBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: COLORS.surface,
  fontSize: 14, fontWeight: 700, cursor: 'pointer', flexShrink: 0, justifyContent: 'center',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
  fontSize: 14, fontWeight: 600, cursor: 'pointer',
};
const itemCard: React.CSSProperties = {
  marginLeft: 34, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 14, border: `1px solid ${COLORS.border}`,
  background: COLORS.surface, textDecoration: 'none', transition: 'background .12s',
};
const actionPill: React.CSSProperties = {
  flexShrink: 0, minHeight: 32, padding: '0 12px', borderRadius: 999, background: COLORS.text, color: COLORS.surface, fontSize: 12, fontWeight: 700,
  display: 'inline-flex', alignItems: 'center',
};
const understood: React.CSSProperties = {
  margin: '0 0 0 34px', fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.5,
};
const guessChip: React.CSSProperties = {
  fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: COLORS.fill, color: COLORS.textSecondary,
};
