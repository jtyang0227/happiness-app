import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DatePoll, HelperAskResult, HelperNudgePreview, HelperSignalKind, HelperSignals } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import { followApi } from '../../services/api';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { HelperCard, HelperRole, helperCards } from '../../utils/helperCards';
import HelperShareSheet from './HelperShareSheet';
import AgentBoard from './AgentBoard';
import DatePollCard from './DatePollCard';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 모임 속 도우미 "해피" — 이야기 탭 맨 위. DESIGN_PROMPT_gathering-helper.md.
 * 카드는 규칙(utils/helperCards)이 정하고, 알림을 보내는 일은 모임장이 확인해야만 한다.
 */
type Props = {
  gathering: any;
  role: HelperRole;
  user: { id: number } | null;
};

const errMsg = (e: any, fallback: string) => apiErrorMessage(e, fallback);

/** 신호(조금 늦어요·다음에도 갈래요)를 쓰는 카드 */
const SIGNAL_CARDS = new Set(['SOON', 'LIVE', 'ENDED_MEMBER', 'ENDED_CREATOR']);

export default function HelperPanel({ gathering, role, user }: Props) {
  // 해피에게 맡긴 모임이면 "더 모으기"·"다시 열기" 카드는 진행표의 확인 카드가 대신한다(같은 버튼이 두 번 보이지 않게)
  const [agentOn, setAgentOn] = useState(false);
  // 다음 출사 날짜 투표 — 끝난 모임의 참여자·모임장. 투표가 있으면 "같은 모임 다시 열기"는 투표 카드의 결정이 대신한다
  const [datePoll, setDatePoll] = useState<DatePoll | null>(null);
  const pollRole = gathering.status === 'ENDED' && (role === 'CREATOR' || role === 'PARTICIPATING');
  useEffect(() => {
    if (!pollRole || !user) return undefined;
    let alive = true;
    gatheringApi.getDatePoll(gathering.id).then((p) => { if (alive) setDatePoll(p); }).catch(() => {});
    return () => { alive = false; };
  }, [pollRole, user?.id, gathering.id]);
  const cards = helperCards(gathering, role).filter((c) => !((agentOn || datePoll?.exists) && (c.kind === 'NUDGE' || c.kind === 'ENDED_CREATOR')));
  const needsSignals = !!user && cards.some((c) => SIGNAL_CARDS.has(c.kind));
  const [signals, setSignals] = useState<HelperSignals | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  useEffect(() => {
    if (!needsSignals) return undefined;
    let alive = true;
    gatheringApi.getHelperSignals(gathering.id).then((s) => { if (alive) setSignals(s); }).catch(() => {});
    return () => { alive = false; };
  }, [needsSignals, gathering.id]);
  if (!user) return null;
  return (
    <section aria-labelledby="helper-title" className="hp-wrap" style={{ marginBottom: 20 }}>
      <style>{`
        @keyframes hpIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .hp-card { animation: hpIn .2s ease both; }
        .hp-btn { transition: background .12s; }
        .hp-btn:hover:not(:disabled) { background: ${COLORS.accent}; }
        .hp-btn:focus-visible, .hp-ghost:focus-visible, .hp-input:focus-visible, .hp-check:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .hp-ghost:hover:not(:disabled) { background: ${COLORS.fill}; }
        @media (prefers-reduced-motion: reduce) { .hp-card { animation: none; } }
      `}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <span aria-hidden="true" style={{
          width: 32, height: 32, borderRadius: '50%', background: COLORS.text, color: COLORS.surface,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800, flexShrink: 0,
        }}>해</span>
        <h2 id="helper-title" style={{ margin: 0, fontSize: 15, fontWeight: 800, color: COLORS.text }}>
          해피 <span style={{ fontWeight: 500, color: COLORS.textMuted }}>· 모임 도우미</span>
        </h2>
      </div>
      {role === 'CREATOR' && <AgentBoard gatheringId={gathering.id} onEntrusted={setAgentOn} />}
      {cards.map((c) => (
        <CardBox key={c.kind}>
          <CardBody card={c} gathering={gathering} user={user} role={role} signals={signals} onSignals={setSignals} />
        </CardBox>
      ))}
      {datePoll && (datePoll.exists || datePoll.canCreate) && (
        <CardBox><DatePollCard gathering={gathering} poll={datePoll} onPoll={setDatePoll} /></CardBox>
      )}
      {role !== 'NONE' && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '-2px 0 10px' }}>
          <button type="button" className="hp-ghost" onClick={() => setShareOpen(true)} style={{ ...ghostBtn, minHeight: 40, fontSize: 13 }}>
            카톡·메일로 보낼 문구
          </button>
        </div>
      )}
      {shareOpen && <HelperShareSheet gatheringId={gathering.id} onClose={() => setShareOpen(false)} />}
      <AskBox gatheringId={gathering.id} />
    </section>
  );
}

function CardBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="hp-card" style={{
      padding: 16, borderRadius: 16, border: `1px solid ${COLORS.border}`, background: COLORS.surface, marginBottom: 10,
    }}>{children}</div>
  );
}

function Text({ children }: { children: React.ReactNode }) {
  return <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: COLORS.text }}>{children}</p>;
}

const primaryBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: COLORS.surface,
  fontSize: 14, fontWeight: 700, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
  fontSize: 14, fontWeight: 600, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
const row: React.CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 };

type SignalProps = { signals: HelperSignals | null; onSignals: (s: HelperSignals) => void };

/** "민지, 준호, 서연 외 2명" */
function namesLabel(names: string[], count: number) {
  const shown = names.slice(0, 3).join(', ');
  const rest = count - Math.min(names.length, 3);
  return rest > 0 ? `${shown}${shown ? ' ' : ''}외 ${rest}명` : shown;
}

function Muted({ children }: { children: React.ReactNode }) {
  return <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.5, color: COLORS.textSecondary }}>{children}</p>;
}

function CardBody({ card, gathering, user, role, signals, onSignals }: { card: HelperCard; gathering: any; user: { id: number }; role: HelperRole } & SignalProps) {
  switch (card.kind) {
    case 'NUDGE': return <NudgeCard text={card.text} gatheringId={gathering.id} />;
    case 'FULL':
      return (<>
        <Text>{card.text}</Text>
        <div style={row}><Link className="hp-ghost" to={`/gatherings/${gathering.id}/manage`} style={ghostBtn}>참여자 관리</Link></div>
      </>);
    // 곧 시작·진행 중 — 캘린더·피드 버튼은 바로 위·아래에 이미 있다. 참여자는 "조금 늦어요", 모임장은 늦는 사람을 본다
    case 'SOON':
    case 'LIVE':
      return (<>
        <Text>{card.text}</Text>
        {role === 'CREATOR' && signals && signals.lateCount > 0 && (
          <Muted>조금 늦는 사람 {signals.lateCount}명 · {namesLabel(signals.lateNames, signals.lateCount)}</Muted>
        )}
        {role === 'PARTICIPATING' && (
          <SignalButton gatheringId={gathering.id} kind="LATE" done={!!signals?.myLate} onSignals={onSignals}
            label="조금 늦어요" doneLabel="늦는다고 알렸어요" hint="누르면 모임장에게만 알려요." toastText="모임장에게 알렸어요." />
        )}
      </>);
    case 'PREP': return <PrepCard text={card.text} items={card.items} storageKey={`helper_prep_${gathering.id}_${user.id}`} />;
    case 'ENDED_MEMBER': return <EndedMemberCard text={card.text} gathering={gathering} user={user} signals={signals} onSignals={onSignals} />;
    case 'ENDED_CREATOR':
      return (<>
        <Text>{card.text}</Text>
        {signals && signals.nextCount > 0 && (
          <Muted>다음에도 오고 싶다는 사람 {signals.nextCount}명 · {namesLabel(signals.nextNames, signals.nextCount)}</Muted>
        )}
        <div style={row}><Link className="hp-btn" to={`/gatherings/new?from=${gathering.id}`} style={primaryBtn}>같은 모임 다시 열기</Link></div>
      </>);
    default: return null;
  }
}

/** 더 모으기 — 미리보기로 받는 사람 수와 문구를 확인창에 그대로 보여 주고, 확인해야 보낸다 */
function NudgeCard({ text, gatheringId }: { text: string; gatheringId: number }) {
  const [preview, setPreview] = useState<HelperNudgePreview | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    gatheringApi.getHelperNudge(gatheringId).then((p) => { if (alive) setPreview(p); }).catch(() => {});
    return () => { alive = false; };
  }, [gatheringId]);

  async function send() {
    setBusy(true);
    try {
      const p = await gatheringApi.getHelperNudge(gatheringId);
      setPreview(p);
      if (!p.canSend) { toast(p.reason || '지금은 알릴 수 없어요.', { kind: 'info' }); return; }
      const ok = await confirmDialog({
        title: `${p.recipientCount}명에게 알릴까요?`,
        message: `보낼 알림: ${p.message}\n\n팔로워와 지난 모임에 함께한 분께 앱 알림으로 가요. 이 모임에는 한 번만 보낼 수 있어요.`,
        confirmLabel: '알리기',
        cancelLabel: '그만두기',
      });
      if (!ok) return;
      const r = await gatheringApi.sendHelperNudge(gatheringId);
      toast(r.sent ? `${r.sent}명에게 알렸어요.` : '알릴 사람이 없었어요.', { kind: 'success' });
      setPreview({ ...p, canSend: false, alreadySent: r.sent > 0, sentCount: r.sent, reason: '이미 한 번 알렸어요.' });
    } catch (e) {
      toast(errMsg(e, '알리지 못했어요. 잠시 후 다시 눌러 주세요.'), { kind: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const sent = preview?.alreadySent;
  const empty = preview && !sent && preview.canSend === false && preview.recipientCount === 0;
  return (<>
    <Text>{text}</Text>
    <div style={row}>
      {sent ? (
        <span style={{ ...ghostBtn, cursor: 'default', color: COLORS.textSecondary }}>알렸어요 · {preview.sentCount}명</span>
      ) : (
        <button type="button" className="hp-btn" onClick={send} disabled={busy || !!empty} style={{ ...primaryBtn, opacity: busy || empty ? 0.5 : 1, cursor: busy || empty ? 'not-allowed' : 'pointer' }}>
          {busy ? '알리는 중…' : '더 모으기'}
        </button>
      )}
    </div>
    {!sent && preview && (
      <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textMuted }}>
        {empty ? preview.reason : `팔로워·지난 모임 참여자 ${preview.recipientCount}명에게 한 번 알릴 수 있어요.`}
      </p>
    )}
  </>);
}

/** 참여자 → 모임장 신호 버튼. 한 번 누르면 끝(다시 눌러도 서버는 한 번만 보낸다) */
function SignalButton({ gatheringId, kind, done, onSignals, label, doneLabel, hint, toastText, after }: {
  gatheringId: number; kind: HelperSignalKind; done: boolean; onSignals: (s: HelperSignals) => void;
  label: string; doneLabel: string; hint: string; toastText: string; after?: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try {
      onSignals(await gatheringApi.sendHelperSignal(gatheringId, kind));
      if (after) await after().catch(() => {});
      toast(toastText, { kind: 'success' });
    } catch (e) {
      toast(errMsg(e, '보내지 못했어요. 잠시 후 다시 눌러 주세요.'), { kind: 'error' });
    } finally { setBusy(false); }
  }
  if (done) return <div style={row}><span style={{ ...ghostBtn, cursor: 'default', color: COLORS.textSecondary }}>✓ {doneLabel}</span></div>;
  return (<>
    <div style={row}>
      <button type="button" className="hp-ghost" onClick={send} disabled={busy} style={{ ...ghostBtn, opacity: busy ? 0.5 : 1 }}>{busy ? '보내는 중…' : label}</button>
    </div>
    <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textMuted }}>{hint}</p>
  </>);
}

/** 준비물 체크 — 이 기기에만 저장 */
function PrepCard({ text, items, storageKey }: { text: string; items: string[]; storageKey: string }) {
  const [done, setDone] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem(storageKey) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  const toggle = (it: string) => setDone((prev) => {
    const next = prev.includes(it) ? prev.filter((x) => x !== it) : [...prev, it];
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* 저장 못 해도 화면은 바뀜 */ }
    return next;
  });
  const count = items.filter((it) => done.includes(it)).length;
  return (<>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
      <Text>{text}</Text>
      <span style={{ fontSize: 13, fontWeight: 700, color: COLORS.textSecondary, flexShrink: 0 }}>{count}/{items.length}</span>
    </div>
    <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {items.map((it) => {
        const on = done.includes(it);
        return (
          <li key={it}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, padding: '0 12px', borderRadius: 12, background: COLORS.fill, cursor: 'pointer' }}>
              <input className="hp-check" type="checkbox" checked={on} onChange={() => toggle(it)} style={{ width: 18, height: 18, accentColor: COLORS.primary }} />
              <span style={{ fontSize: 14, color: on ? COLORS.textMuted : COLORS.text, textDecoration: on ? 'line-through' : 'none' }}>{it}</span>
            </label>
          </li>
        );
      })}
    </ul>
    <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textMuted }}>체크는 이 기기에만 남아요.</p>
  </>);
}

/** 끝난 출사(참여자) — 베스트 고르기 + "다음에도 갈래요"(모임장에게 알리고, 팔로우로 다음 출사 소식 받기) */
function EndedMemberCard({ text, gathering, user, signals, onSignals }: { text: string; gathering: any; user: { id: number } } & SignalProps) {
  const hostId = gathering.createdBy;
  const noun = gathering.category === 'PERFORMANCE' ? '모임' : '출사';
  async function followHost() {
    if (!hostId || hostId === user.id) return;
    const r = await followApi.isFollowing(user.id, hostId);
    if (!r?.data?.following) await followApi.follow(user.id, hostId);
  }
  return (<>
    <Text>{text}</Text>
    <div style={row}>
      <Link className="hp-btn" to={`/gatherings/${gathering.id}/album`} style={primaryBtn}>앨범에서 고르기</Link>
    </div>
    {signals && (
      <SignalButton gatheringId={gathering.id} kind="NEXT" done={signals.myNext} onSignals={onSignals} after={followHost}
        label="다음에도 갈래요" doneLabel="다음에도 간다고 알렸어요" hint={`모임장에게 알리고, 다음 ${noun} 소식도 받아요.`}
        toastText={`모임장에게 알렸어요. 다음 ${noun === '모임' ? '모임이' : '출사가'} 열리면 알려 드려요.`} />
    )}
  </>);
}

/** 해피에게 묻기 — 답은 나에게만 보이고 저장하지 않는다 */
function AskBox({ gatheringId }: { gatheringId: number }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState('');
  const [result, setResult] = useState<HelperAskResult | null>(null);
  const [error, setError] = useState('');
  const text = q.trim();
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (text.length < 2 || busy) return;
    setBusy(true); setError('');
    try {
      const r = await gatheringApi.askHelper(gatheringId, text);
      setAsked(text); setResult(r); setQ('');
    } catch (err) {
      setError(errMsg(err, '지금은 답하지 못했어요. 잠시 후 다시 물어봐 주세요.'));
    } finally { setBusy(false); }
  }
  return (
    <div style={{ padding: 16, borderRadius: 16, background: COLORS.fill }}>
      <form onSubmit={ask} style={{ display: 'flex', gap: 8 }}>
        <label htmlFor={`helper-ask-${gatheringId}`} className="sr-only">해피에게 물어보기</label>
        <input
          id={`helper-ask-${gatheringId}`} className="hp-input" value={q} onChange={(e) => setQ(e.target.value)} maxLength={200}
          placeholder="예: 몇 시에 끝나요?" autoComplete="off"
          style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '0 14px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, fontSize: 14, color: COLORS.text }}
        />
        <button type="submit" className="hp-btn" disabled={busy || text.length < 2} style={{ ...primaryBtn, padding: '0 16px', opacity: busy || text.length < 2 ? 0.5 : 1, cursor: busy || text.length < 2 ? 'not-allowed' : 'pointer' }}>
          {busy ? '…' : '묻기'}
        </button>
      </form>
      {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13, color: COLORS.dangerDark }}>{error}</p>}
      {result && (
        <div aria-live="polite" style={{ marginTop: 12 }}>
          <p style={{ margin: '0 0 6px', fontSize: 12, color: COLORS.textMuted }}>나: {asked}</p>
          <div style={{ padding: '10px 14px', borderRadius: '4px 14px 14px 14px', background: COLORS.surface, border: `1px solid ${COLORS.border}` }}>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: COLORS.text }}>{result.answer}</p>
          </div>
          {result.source !== 'NONE' && (
            <p style={{ margin: '6px 0 0', fontSize: 12, color: COLORS.textMuted }}>
              {result.source === 'RULE' ? '모임 정보로 답했어요' : '모임 정보를 보고 해피가 정리했어요'} · 나에게만 보여요
            </p>
          )}
        </div>
      )}
    </div>
  );
}
