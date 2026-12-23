import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type { DateAvailability, DatePoll } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import BottomSheet from '../common/BottomSheet';
import { toast } from '../../utils/toast';
import { apiErrorMessage } from '../../utils/errorMessage';
import { checkOptions, closesLabel, dayLabel, defaultClosesAt, suggestOptions, timeLabel } from '../../utils/datePoll';

/**
 * 다음 출사 날짜 투표(A안) — 끝난 모임 이야기 탭의 해피 카드. DESIGN_PROMPT_next-outing-date-vote.md.
 * 모임장이 후보를 정하면 참여자는 후보마다 가능/어려워요, 결과가 모이면 모임장에게 "이 날로 열까요?".
 * 누가 골랐는지는 보이지 않고 수만 보인다.
 */
type Props = {
  gathering: any;
  poll: DatePoll;
  onPoll: (p: DatePoll) => void;
};

const primaryBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: COLORS.surface,
  fontSize: 14, fontWeight: 700, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
  fontSize: 14, fontWeight: 600, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
};
const row: React.CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 };
const muted: React.CSSProperties = { margin: '10px 0 0', fontSize: 13, lineHeight: 1.5, color: COLORS.textSecondary };

export default function DatePollCard({ gathering, poll, onPoll }: Props) {
  const noun = gathering.category === 'PERFORMANCE' ? '모임' : '출사';
  const [sheet, setSheet] = useState(false);
  const others = poll.askCount ?? 0;

  if (!poll.exists) {
    if (!poll.canCreate) return null;
    return (<>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: COLORS.text }}>
        다음 {noun} 날짜, 참여자에게 먼저 물어볼까요? 후보를 고르면 해피가 가능한 날을 모아 드려요.
      </p>
      <div style={row}>
        <button type="button" className="hp-btn" onClick={() => setSheet(true)} style={primaryBtn}>날짜 물어보기</button>
      </div>
      {sheet && <CreateSheet gathering={gathering} others={others} onClose={() => setSheet(false)} onPoll={onPoll} />}
    </>);
  }

  const best = poll.options.find((o) => o.id === poll.bestOptionId) || null;
  const allIn = poll.memberCount > 0 && poll.respondedCount >= poll.memberCount;
  const showDecision = poll.isCreator && (poll.closed || allIn);
  return (<>
    <p style={{ margin: 0, fontSize: 15, fontWeight: 800, color: COLORS.text }}>
      {poll.closed ? `다음 ${noun} 날짜 투표가 끝났어요` : `다음 ${noun}, 언제가 좋아요?`}
    </p>
    <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {poll.options.map((o) => (
        <OptionRow key={o.id} gatheringId={gathering.id} option={o} canVote={poll.canVote} isBest={(poll.closed || allIn) && o.id === poll.bestOptionId} onPoll={onPoll} />
      ))}
    </ul>
    <p style={muted}>
      {poll.closed ? '마감됐어요' : `${closesLabel(poll.closesAt || '')}에 마감해요`} · 응답 {poll.respondedCount}/{poll.memberCount}명
      {!poll.closed && ' · 누가 골랐는지는 안 보여요'}
    </p>
    {poll.closed && !poll.isCreator && (
      <p style={muted}>{best ? `${dayLabel(best.startsAt)}이 가장 많아요. 모임장이 열면 가능하다고 한 분께 먼저 알려 드려요.` : '가능한 날이 모이지 않았어요.'}</p>
    )}
    {poll.isCreator && poll.respondedCount === 0 && !poll.closed && (
      <div style={row}>
        <button type="button" className="hp-ghost" onClick={() => setSheet(true)} style={{ ...ghostBtn, minHeight: 40, fontSize: 13 }}>후보 고치기</button>
      </div>
    )}
    {showDecision && <Decision gathering={gathering} poll={poll} best={best} noun={noun} />}
    {sheet && <CreateSheet gathering={gathering} others={others} onClose={() => setSheet(false)} onPoll={onPoll} initial={poll} />}
  </>);
}

function OptionRow({ gatheringId, option, canVote, isBest, onPoll }: {
  gatheringId: number; option: DatePoll['options'][number]; canVote: boolean; isBest: boolean; onPoll: (p: DatePoll) => void;
}) {
  const [busy, setBusy] = useState<DateAvailability | null>(null);
  async function vote(a: DateAvailability) {
    if (busy || option.mine === a) return;
    setBusy(a);
    try {
      onPoll(await gatheringApi.voteDate(gatheringId, option.id, a));
    } catch (e) {
      toast(apiErrorMessage(e, '저장하지 못했어요. 잠시 후 다시 눌러 주세요.'), { kind: 'error' });
    } finally { setBusy(null); }
  }
  const pill = (a: DateAvailability, label: string) => {
    const on = option.mine === a;
    return (
      <button type="button" aria-pressed={on} onClick={() => vote(a)} disabled={!!busy}
        style={{
          minHeight: 40, minWidth: 64, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: 700, cursor: busy ? 'wait' : 'pointer',
          border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : COLORS.surface, color: on ? COLORS.surface : COLORS.text,
        }}>{busy === a ? '…' : label}</button>
    );
  };
  return (
    <li style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12,
      background: isBest ? COLORS.surface : COLORS.fill, border: `1px solid ${isBest ? COLORS.primary : 'transparent'}`,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>
          {dayLabel(option.startsAt)}{isBest && <span style={{ marginLeft: 6, fontSize: 12, color: COLORS.textSecondary }}>가장 많아요</span>}
        </div>
        <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 2 }}>
          {timeLabel(option.startsAt)} · 가능 {option.available}명
        </div>
      </div>
      {canVote && <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>{pill('AVAILABLE', '가능')}{pill('UNAVAILABLE', '어려워요')}</div>}
    </li>
  );
}

/** 모임장 — 가장 많은 날로 열기. 폼이 지난 정보와 그 날짜로 채워지고, 만들면 가능한 사람에게 먼저 알린다 */
function Decision({ gathering, poll, best, noun }: { gathering: any; poll: DatePoll; best: DatePoll['options'][number] | null; noun: string }) {
  if (poll.openedGatheringId) {
    return (
      <div style={{ ...row, alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: COLORS.textSecondary }}>다음 {noun === '모임' ? '모임을' : '출사를'} 열었어요.</span>
        <Link className="hp-ghost" to={`/gatherings/${poll.openedGatheringId}`} style={{ ...ghostBtn, minHeight: 40, fontSize: 13 }}>보러 가기</Link>
      </div>
    );
  }
  return (
    <div style={{ marginTop: 12, padding: 14, borderRadius: 12, background: COLORS.fill }}>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: COLORS.text }}>
        {best
          ? `${dayLabel(best.startsAt)}이 ${best.available}명으로 가장 많아요. 이 날로 다음 ${noun === '모임' ? '모임을' : '출사를'} 열까요?`
          : `가능한 날을 고른 사람이 없어요. 다른 날로 열어 볼까요?`}
      </p>
      <div style={row}>
        {best && <Link className="hp-btn" to={`/gatherings/new?from=${gathering.id}&dateOption=${best.id}`} style={primaryBtn}>이 날로 열기</Link>}
        <Link className="hp-ghost" to={`/gatherings/new?from=${gathering.id}`} style={ghostBtn}>다른 날로 열기</Link>
      </div>
      {best && <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textMuted }}>지난 정보가 채워진 폼이 열려요. 만들면 가능하다고 한 {best.available}명에게 먼저 알려요.</p>}
    </div>
  );
}

/** 후보 고르기 — 같은 요일·시각으로 3개 제안, 2~4개, 마감 */
function CreateSheet({ gathering, others, onClose, onPoll, initial }: {
  gathering: any; others: number; onClose: () => void; onPoll: (p: DatePoll) => void; initial?: DatePoll;
}) {
  const now = new Date();
  const [options, setOptions] = useState<string[]>(() => (initial?.options.length
    ? initial.options.map((o) => o.startsAt.slice(0, 16))
    : suggestOptions(gathering.startDateTime, now)));
  const [closesAt, setClosesAt] = useState(() => initial?.closesAt?.slice(0, 16) || defaultClosesAt(suggestOptions(gathering.startDateTime, now)[0], now));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (i: number, v: string) => setOptions((prev) => prev.map((x, j) => (j === i ? v : x)));

  async function save() {
    const err = checkOptions(options, closesAt, new Date());
    if (err) { setError(err); return; }
    setBusy(true); setError('');
    try {
      const list = Array.from(new Set(options.filter(Boolean))).map((o) => `${o}:00`);
      onPoll(await gatheringApi.setDatePoll(gathering.id, { options: list, closesAt: `${closesAt}:00` }));
      toast(initial ? '후보를 고쳤어요.' : others ? `참여자 ${others}명에게 물어봤어요.` : '날짜 투표를 열었어요.', { kind: 'success' });
      onClose();
    } catch (e) {
      setError(apiErrorMessage(e, '저장하지 못했어요. 잠시 후 다시 눌러 주세요.'));
    } finally { setBusy(false); }
  }

  const input: React.CSSProperties = {
    flex: 1, minWidth: 0, minHeight: 44, padding: '0 12px', borderRadius: 12, border: `1px solid ${COLORS.border}`,
    background: COLORS.surface, fontSize: 15, color: COLORS.text,
  };
  return (
    <BottomSheet title="다음 출사 날짜 물어보기" onClose={onClose} footer={(
      <div style={{ padding: '12px 20px 16px', borderTop: `1px solid ${COLORS.border}` }}>
        {error && <p role="alert" style={{ margin: '0 0 10px', fontSize: 13, color: COLORS.dangerText }}>{error}</p>}
        <button type="button" onClick={save} disabled={busy} style={{ ...primaryBtn, width: '100%', opacity: busy ? 0.6 : 1 }}>
          {busy ? '저장하는 중…' : initial ? '후보 저장' : others ? `참여자 ${others}명에게 묻기` : '투표 열기'}
        </button>
      </div>
    )}>
      <div style={{ padding: '4px 20px 12px' }}>
      <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.6, color: COLORS.textSecondary }}>
        지난 모임과 같은 요일·시각으로 골라 뒀어요. 2~4개까지, 바꿔도 돼요. 참여자는 후보마다 가능/어려워요만 누르면 돼요.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {options.map((o, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label htmlFor={`dp-opt-${i}`} style={{ width: 44, flexShrink: 0, fontSize: 13, color: COLORS.textSecondary }}>후보 {i + 1}</label>
            <input id={`dp-opt-${i}`} type="datetime-local" value={o} onChange={(e) => set(i, e.target.value)} style={input} />
            {options.length > 2 && (
              <button type="button" aria-label={`후보 ${i + 1} 빼기`} onClick={() => setOptions((p) => p.filter((_, j) => j !== i))}
                style={{ ...ghostBtn, minHeight: 40, width: 40, padding: 0 }}>✕</button>
            )}
          </div>
        ))}
      </div>
      {options.length < 4 && (
        <button type="button" onClick={() => setOptions((p) => [...p, ''])} style={{ ...ghostBtn, minHeight: 40, fontSize: 13, marginTop: 10 }}>＋ 후보 더하기</button>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 16 }}>
        <label htmlFor="dp-close" style={{ width: 44, flexShrink: 0, fontSize: 13, color: COLORS.textSecondary }}>마감</label>
        <input id="dp-close" type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} style={input} />
      </div>
      <p style={{ margin: '10px 0 0', fontSize: 12, color: COLORS.textMuted }}>마감이 지나면 해피가 가장 많이 되는 날을 알려 드려요. 응답이 생기면 후보는 못 바꿔요.</p>
      </div>
    </BottomSheet>
  );
}
