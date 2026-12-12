import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { SeatPlan, SeatViewMode, TicketSummary } from '@happiness/api-contract';
import { COLORS } from '../constants/colors';
import gatheringApi from '../services/gatheringApi';
import useTicketClock from '../hooks/useTicketClock';
import useVendorOffset from '../hooks/useVendorOffset';
import { formatCountdown, formatKstWall } from '../utils/serverClock';
import { apiErrorMessage } from '../utils/errorMessage';

/**
 * 공연·전시 모임 — 오픈 순간 화면(다크 전체 화면) + 내 좌석 우선순위 편집 시트.
 * 메모·카운트다운만 한다. 예매처 접속·좌석 자동 선택은 하지 않는다(약관·공연법).
 * DESIGN_PROMPT_gathering-performance-ticket.md 화면 3.
 */
const MAX_ITEMS = 5;
type Row = { zone: string; note: string };

export default function GatheringTicketPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [ticket, setTicket] = useState<TicketSummary | null>(null);
  const [receivedAt, setReceivedAt] = useState(Date.now());
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    Promise.all([gatheringApi.getDetail(id), gatheringApi.getTicket(id)])
      .then(([g, t]) => { setTitle(g.title); setTicket(t); setReceivedAt(Date.now()); })
      .catch((e) => setError(e?.response?.status === 404 ? '공연·전시 모임이 아니에요.' : '불러오지 못했어요. 잠시 후 다시 시도해 주세요.'));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const vendorOffset = useVendorOffset(id, ticket?.url);
  const { phase, remainingMs } = useTicketClock(ticket, receivedAt, vendorOffset ?? 0);
  const plan = ticket?.myPlan;

  const shell: React.CSSProperties = {
    minHeight: '100dvh', background: COLORS.darkBg, color: '#FFFFFF', boxSizing: 'border-box',
    padding: 'max(16px, env(safe-area-inset-top)) 16px max(20px, env(safe-area-inset-bottom))',
  };
  const inner: React.CSSProperties = { maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18, minHeight: 'calc(100dvh - 36px)' };

  if (error || !ticket) {
    return (
      <main style={shell}>
        <div style={inner}>
          <BackButton onClick={() => navigate(`/gatherings/${id}`)} />
          {error ? <p role="alert" style={{ color: '#FFB4B4', fontSize: 14 }}>{error}</p> : <p style={{ color: '#999999', fontSize: 14 }}>불러오는 중...</p>}
        </div>
      </main>
    );
  }

  const items = plan?.items ?? [];
  const top = ticket.zoneDemand.slice(0, 3);
  return (
    <main style={shell}>
      <div style={inner}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <BackButton onClick={() => navigate(`/gatherings/${id}`)} />
          {ticket.canPlan && (
            <button type="button" onClick={() => setEditing(true)} style={{ height: 40, padding: '0 16px', borderRadius: 999, border: '1px solid #3A3A3A', background: 'transparent', color: '#FFFFFF', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
              우선순위 고치기
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 13, color: '#BBBBBB' }}>{title}{phase ? ` · ${phase.name}` : ''}</span>
          {phase ? (
            <>
              <span role="timer" aria-live="off" style={{ fontSize: 52, fontWeight: 700, letterSpacing: '-1px', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
                {formatCountdown(remainingMs)}
              </span>
              <span style={{ fontSize: 13, color: '#BBBBBB' }}>{formatKstWall(phase.opensAt)} KST 오픈 · {vendorOffset != null ? '예매처 시계 기준 · ±1초' : '서버 시각 기준'}</span>
            </>
          ) : (
            <span style={{ fontSize: 22, fontWeight: 700 }}>{ticket.phases.length ? '예매 오픈 일정이 모두 지났어요' : '예매 오픈 일정이 아직 없어요'}</span>
          )}
        </div>

        {ticket.canPlan ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#DDDDDD' }}>
              내 우선순위 · {plan?.viewMode === 'STANDING' ? '스탠딩' : '지정석'}{(plan?.togetherCount ?? 1) > 1 ? ` · 연석 ${plan?.togetherCount}명` : ''}
            </span>
            {(plan?.round || plan?.price) && (
              <span style={{ fontSize: 15, fontWeight: 600, color: '#FFFFFF', overflowWrap: 'anywhere' }}>
                {[plan?.round, plan?.price].filter(Boolean).join(' · ')}
              </span>
            )}
            {items.length === 0 && (
              <button type="button" onClick={() => setEditing(true)} style={{ height: 72, borderRadius: 16, border: '1px dashed #4A4A4A', background: 'transparent', color: '#DDDDDD', fontSize: 15, cursor: 'pointer', fontFamily: 'inherit' }}>
                + 노릴 구역을 순서대로 적어 두세요
              </button>
            )}
            {items.map((it, i) => (
              <div key={i} style={{
                background: i === 0 ? '#FFFFFF' : '#2A2A2A', color: i === 0 ? COLORS.darkOnAccent : '#FFFFFF',
                borderRadius: 16, padding: i === 0 ? 16 : 14, display: 'flex', gap: 12, alignItems: 'center',
              }}>
                <span style={{ fontSize: i === 0 ? 28 : 22, fontWeight: 700, minWidth: 20 }}>{i + 1}</span>
                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <span style={{ fontSize: i === 0 ? 20 : 17, fontWeight: i === 0 ? 700 : 600, overflowWrap: 'anywhere' }}>{it.zone}</span>
                  {it.note && <span style={{ fontSize: i === 0 ? 13 : 12, color: i === 0 ? '#555555' : '#BBBBBB', overflowWrap: 'anywhere' }}>{it.note}</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: 14, color: '#BBBBBB' }}>모임에 참여 신청하면 내 좌석 우선순위를 적어 둘 수 있어요.</p>
        )}

        {top.length > 0 && (
          <div style={{ background: '#1E1E1E', borderRadius: 12, padding: 12, fontSize: 13, color: '#CCCCCC', lineHeight: 1.5 }}>
            같은 모임에서 노리는 1순위 · {top.map((z) => `${z.zone} ${z.count}명`).join(' · ')}
          </div>
        )}

        <div style={{ flex: 1 }} />
        {ticket.url && (
          <a href={ticket.url} target="_blank" rel="noopener noreferrer" style={{
            height: 56, borderRadius: 999, background: '#FFFFFF', color: COLORS.darkOnAccent, display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 17, fontWeight: 700, textDecoration: 'none',
          }}>
            예매처 열기{ticket.vendor ? ` (${ticket.vendor})` : ''} ↗
          </a>
        )}
        <span style={{ fontSize: 12, color: '#999999', textAlign: 'center' }}>예매처 화면에서 직접 골라 주세요. 자동 선택은 하지 않아요.</span>
      </div>

      {editing && plan && (
        <SeatPlanSheet
          plan={plan} phaseLabel={phase ? `${phase.name} ${formatKstWall(phase.opensAt)} KST` : ''}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); load(); }}
          gatheringId={id}
        />
      )}
    </main>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="모임으로 돌아가기" style={{ width: 44, height: 44, marginLeft: -10, border: 'none', background: 'transparent', color: '#FFFFFF', fontSize: 20, cursor: 'pointer', borderRadius: 12 }}>
      ←
    </button>
  );
}

/** 좌석 우선순위 편집(밝은 시트) — 관람 방식·순위(↑↓·빼기·추가)·연석 인원·공유 */
function SeatPlanSheet({ plan, phaseLabel, gatheringId, onClose, onSaved }: { plan: SeatPlan; phaseLabel: string; gatheringId: string; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<SeatViewMode>(plan.viewMode);
  const [rows, setRows] = useState<Row[]>(plan.items.length ? plan.items.map((x) => ({ zone: x.zone, note: x.note ?? '' })) : [{ zone: '', note: '' }]);
  const [together, setTogether] = useState(plan.togetherCount || 1);
  const [shared, setShared] = useState(plan.shared);
  const [round, setRound] = useState(plan.round ?? '');
  const [price, setPrice] = useState(plan.price ?? '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const move = (i: number, d: number) => setRows((prev) => {
    const j = i + d;
    if (j < 0 || j >= prev.length) return prev;
    const next = [...prev];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  const edit = (i: number, k: keyof Row, v: string) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  async function save() {
    setSaving(true); setErr('');
    try {
      await gatheringApi.saveSeatPlan(gatheringId, {
        viewMode: mode, togetherCount: together, shared,
        round: round.trim() || null, price: price.trim() || null,
        items: rows.filter((r) => r.zone.trim()).map((r) => ({ zone: r.zone.trim(), note: r.note.trim() || null })),
      });
      onSaved();
    } catch (e) {
      setErr(apiErrorMessage(e, '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'));
      setSaving(false);
    }
  }

  const chip = (on: boolean): React.CSSProperties => ({
    height: 40, padding: '0 16px', borderRadius: 999, fontSize: 14, fontWeight: on ? 600 : 500, cursor: 'pointer', fontFamily: 'inherit',
    border: on ? 'none' : `1px solid ${COLORS.border}`, background: on ? COLORS.primary : COLORS.surface, color: on ? '#FFFFFF' : COLORS.text,
  });
  const small: React.CSSProperties = { width: 36, height: 36, borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 };
  const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: `1px solid ${COLORS.border}`, fontSize: 14, color: COLORS.text, background: COLORS.surface, fontFamily: 'inherit' };

  return (
    <div role="presentation" onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div role="dialog" aria-modal="true" aria-label="내 좌석 우선순위" onClick={(e) => e.stopPropagation()} style={{
        width: '100%', maxWidth: 520, maxHeight: '92dvh', background: COLORS.surface, color: COLORS.text, borderRadius: '20px 20px 0 0',
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}>
        <div style={{ height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px 0 16px', borderBottom: `1px solid ${COLORS.borderLight}`, flexShrink: 0 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>내 좌석 우선순위</span>
          <button type="button" onClick={onClose} aria-label="닫기" style={{ width: 44, height: 44, border: 'none', background: 'transparent', fontSize: 18, color: COLORS.textSecondary, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <span style={{ fontSize: 13, color: COLORS.textSecondary }}>{phaseLabel ? `${phaseLabel} · ` : ''}오픈 순간 화면에 크게 띄워 줘요. 고르는 건 직접 해요.</span>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>관람 방식</span>
            <div role="radiogroup" aria-label="관람 방식" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" role="radio" aria-checked={mode === 'SEATED'} onClick={() => setMode('SEATED')} style={chip(mode === 'SEATED')}>앉아서 (지정석)</button>
              <button type="button" role="radio" aria-checked={mode === 'STANDING'} onClick={() => setMode('STANDING')} style={chip(mode === 'STANDING')}>서서 (스탠딩)</button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>회차·가격대 메모</span>
            <input aria-label="회차 메모" value={round} maxLength={40} placeholder="회차 (예: 12/20 토 18시)" onChange={(e) => setRound(e.target.value)} style={input} />
            <input aria-label="가격대 메모" value={price} maxLength={40} placeholder="가격대 (예: R석 15만원까지)" onChange={(e) => setPrice(e.target.value)} style={input} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>순위별 {mode === 'STANDING' ? '구역' : '좌석'}</span>
            {rows.map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', background: COLORS.fill, borderRadius: 12, padding: 10 }}>
                <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 999, background: i === 0 ? COLORS.primary : i === 1 ? '#444444' : '#767676', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, flexShrink: 0, marginTop: 4 }}>{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <input aria-label={`${i + 1}순위 구역`} value={r.zone} maxLength={40} placeholder={mode === 'STANDING' ? '예: 스탠딩 A구역 앞쪽' : '예: 플로어 VIP · A구역'} onChange={(e) => edit(i, 'zone', e.target.value)} style={input} />
                  <input aria-label={`${i + 1}순위 메모`} value={r.note} maxLength={60} placeholder="메모 (예: 통로 쪽, 1~10열)" onChange={(e) => edit(i, 'note', e.target.value)} style={{ ...input, fontSize: 13 }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button type="button" aria-label={`${i + 1}순위 위로`} disabled={i === 0} onClick={() => move(i, -1)} style={{ ...small, opacity: i === 0 ? 0.35 : 1 }}>↑</button>
                  <button type="button" aria-label={`${i + 1}순위 아래로`} disabled={i === rows.length - 1} onClick={() => move(i, 1)} style={{ ...small, opacity: i === rows.length - 1 ? 0.35 : 1 }}>↓</button>
                  <button type="button" aria-label={`${i + 1}순위 빼기`} onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, j) => j !== i) : [{ zone: '', note: '' }]))} style={small}>✕</button>
                </div>
              </div>
            ))}
            {rows.length < MAX_ITEMS && (
              <button type="button" onClick={() => setRows((prev) => [...prev, { zone: '', note: '' }])} style={{ height: 44, borderRadius: 12, border: '1px dashed #BBBBBB', background: COLORS.surface, color: COLORS.text, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
                + 순위 추가 (최대 {MAX_ITEMS}개)
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>같이 앉기</span>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: 12, gap: 8 }}>
              <span style={{ fontSize: 14 }}>{together > 1 ? '붙은 자리(연석)로' : '혼자'}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button type="button" aria-label="인원 줄이기" disabled={together <= 1} onClick={() => setTogether((n) => Math.max(1, n - 1))} style={{ ...small, opacity: together <= 1 ? 0.35 : 1 }}>−</button>
                <span aria-live="polite" style={{ fontSize: 16, fontWeight: 700, minWidth: 32, textAlign: 'center' }}>{together}명</span>
                <button type="button" aria-label="인원 늘리기" disabled={together >= 10} onClick={() => setTogether((n) => Math.min(10, n + 1))} style={{ ...small, opacity: together >= 10 ? 0.35 : 1 }}>+</button>
              </div>
            </div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, cursor: 'pointer' }}>
              <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1 }} />
              <span>1순위 구역을 모임에 보여 주기<br /><span style={{ fontSize: 12, color: COLORS.textSecondary }}>이름과 메모는 보이지 않고, 구역별 인원만 모여요. 같은 구역을 노리는 사람끼리 맞출 수 있어요.</span></span>
            </label>
          </div>
          {err && <span role="alert" style={{ fontSize: 13, color: COLORS.danger }}>{err}</span>}
        </div>
        <div style={{ padding: '12px 16px max(20px, env(safe-area-inset-bottom))', borderTop: `1px solid ${COLORS.borderLight}`, flexShrink: 0 }}>
          <button type="button" onClick={save} disabled={saving} style={{ width: '100%', height: 52, borderRadius: 999, border: 'none', background: saving ? COLORS.textHint : COLORS.primary, color: '#FFFFFF', fontSize: 16, fontWeight: 700, cursor: saving ? 'default' : 'pointer', fontFamily: 'inherit' }}>
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}
