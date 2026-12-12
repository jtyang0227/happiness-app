import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TicketAlertKind, TicketChecklistKey, TicketResultState, TicketSummary } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import useTicketClock from '../../hooks/useTicketClock';
import TicketManager from './TicketManager';
import useVendorOffset from '../../hooks/useVendorOffset';
import { RESULT_LABELS, checklistFor, ticketStage } from '../../utils/ticketAssist';
import { formatCountdown, formatKstWall, kstWallToEpoch } from '../../utils/serverClock';
import AddToCalendarButton from '../calendar/AddToCalendarButton';
import { apiErrorMessage } from '../../utils/errorMessage';

const ALERTS: { key: TicketAlertKind; label: string }[] = [
  { key: 'DAY', label: '하루 전' },
  { key: 'HOUR', label: '1시간 전' },
  { key: 'SOON', label: '10분 전' },
];
const ALL_ALERTS: TicketAlertKind[] = ['DAY', 'HOUR', 'SOON'];

/** 단계 오픈 시각(벽시계) + 30분 — 캘린더 일정 끝 */
function plus30(wall: string) {
  const d = new Date(`${wall.slice(0, 19)}Z`);
  return new Date(d.getTime() + 30 * 60000).toISOString().slice(0, 19);
}

/**
 * 공연·전시 모임 상세 맨 위 — 다음 예매 오픈 카운트다운(서버 시각 보정) + 예매 현황·구역 수요.
 * 예매는 사람이 예매처에서 직접 한다(자동 선택 없음). DESIGN_PROMPT_gathering-performance-ticket.md 화면 2.
 */
export default function TicketHeroCard({ gatheringId, loggedIn }: { gatheringId: number; loggedIn: boolean }) {
  const [ticket, setTicket] = useState<TicketSummary | null>(null);
  const [receivedAt, setReceivedAt] = useState(Date.now());
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [editAlerts, setEditAlerts] = useState(false);

  const load = useCallback(() => {
    gatheringApi.getTicket(gatheringId)
      .then((t) => { setTicket(t); setReceivedAt(Date.now()); setFailed(false); })
      .catch(() => setFailed(true));
  }, [gatheringId]);
  useEffect(() => { load(); }, [load]);

  const vendorOffset = useVendorOffset(gatheringId, ticket?.url);
  const { phase, remainingMs, serverMs } = useTicketClock(ticket, receivedAt, vendorOffset ?? 0);
  const [sound, setSound] = useState(false);
  const [resultDraft, setResultDraft] = useState<{ zone: string; count: number } | null>(null);
  const cued = useRef<{ phaseId: number | null; vibrated: boolean; beeped: boolean }>({ phaseId: null, vibrated: false, beeped: false });

  // 오픈 10초 전 진동(지원 기기), 0초에 짧은 소리(사용자가 켰을 때만) — 단계마다 한 번
  const lastOpen = ticket ? [...ticket.phases].reverse().find((p) => kstWallToEpoch(p.opensAt) <= serverMs) ?? null : null;
  const sinceLastOpen = lastOpen ? serverMs - kstWallToEpoch(lastOpen.opensAt) : null;
  useEffect(() => {
    const id = phase?.id ?? null;
    if (cued.current.phaseId !== id) cued.current = { phaseId: id, vibrated: false, beeped: false };
    if (phase && remainingMs <= 10000 && remainingMs > 0 && !cued.current.vibrated) {
      cued.current.vibrated = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate([150, 100, 150]);
    }
  }, [phase, remainingMs]);
  useEffect(() => {
    if (!sound || sinceLastOpen == null || sinceLastOpen > 2000 || !lastOpen) return;
    if (cued.current.beeped && cued.current.phaseId === lastOpen.id) return;
    cued.current.beeped = true;
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      osc.frequency.value = 880;
      osc.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } catch { /* 소리를 못 내는 기기 */ }
  }, [sound, sinceLastOpen, lastOpen]);

  if (failed) return null;
  if (!ticket) {
    return <div aria-hidden="true" style={{ height: 180, borderRadius: 20, background: COLORS.fill, marginBottom: 20 }} />;
  }

  async function saveAlerts(alerts: TicketAlertKind[]) {
    if (!ticket?.myPlan) return;
    const prev = ticket;
    setErr('');
    // 바로 반영하고, 실패하면 되돌린다
    setTicket({ ...ticket, myPlan: { ...ticket.myPlan, alerts } });
    try {
      await gatheringApi.saveSeatPlan(gatheringId, { alerts });
    } catch (e) {
      setTicket(prev);
      setErr(apiErrorMessage(e, '알림 설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'));
    }
  }

  async function savePlan(body: Parameters<typeof gatheringApi.saveSeatPlan>[1], optimistic?: Partial<NonNullable<TicketSummary['myPlan']>>) {
    if (!ticket?.myPlan) return;
    const prev = ticket;
    setErr('');
    if (optimistic) setTicket({ ...ticket, myPlan: { ...ticket.myPlan, ...optimistic } });
    setSaving(true);
    try {
      await gatheringApi.saveSeatPlan(gatheringId, body);
      load();
    } catch (e) {
      setTicket(prev);
      setErr(apiErrorMessage(e, '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'));
    } finally {
      setSaving(false);
    }
  }

  function toggleCheck(key: TicketChecklistKey) {
    const cur = ticket?.myPlan?.checklist ?? [];
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
    savePlan({ checklist: next }, { checklist: next });
  }

  function pickResult(state: TicketResultState | null) {
    if (state === 'GOT') {
      const r = ticket?.myPlan?.result;
      setResultDraft({ zone: r?.state === 'GOT' ? r.zone ?? '' : ticket?.myPlan?.items[0]?.zone ?? '', count: r?.count ?? ticket?.myPlan?.togetherCount ?? 1 });
      return;
    }
    setResultDraft(null);
    savePlan({ result: state ? { state } : null }, { result: state ? { state, zone: null, count: null } : null, booked: false });
  }

  const alerts = ticket.myPlan?.alerts ?? [];
  const alertsOn = alerts.length > 0;
  const alertText = ALERTS.filter((a) => alerts.includes(a.key)).map((a) => a.label).join(' · ');
  const nextPhase = phase && phase.opensAt ? phase : null;

  const soon = phase != null && remainingMs <= 10 * 60000;
  const stage = ticketStage(phase ? remainingMs : null, sinceLastOpen);
  const bigOpen = stage === 'imminent' || stage === 'go';
  const checklist = checklistFor(ticket.phases.map((p) => p.name));
  const done = ticket.myPlan?.checklist ?? [];
  const myResult = ticket.myPlan?.result ?? null;
  const counts = ticket.resultCounts ?? { got: 0, failed: 0, waiting: 0 };
  const anyResult = counts.got + counts.failed + counts.waiting > 0;
  const clockLabel = vendorOffset != null ? `예매처(${ticket.vendor || '예매처'}) 시계 기준 · ±1초` : '서버 시각 기준';
  const openButton = ticket.url && (
    <a href={ticket.url} target="_blank" rel="noopener noreferrer"
      style={{ height: bigOpen ? 60 : 48, borderRadius: 999, background: soon || bigOpen ? '#FFFFFF' : '#262626', color: soon || bigOpen ? COLORS.darkOnAccent : '#FFFFFF',
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: bigOpen ? 18 : 15, fontWeight: 700, textDecoration: 'none' }}>
      예매처 열기{ticket.vendor ? ` (${ticket.vendor})` : ''} ↗
    </a>
  );
  return (
    <section aria-label="예매 오픈" style={{ marginBottom: 20 }}>
      <div style={{ background: COLORS.darkBg, color: '#FFFFFF', borderRadius: 20, padding: '20px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {bigOpen && openButton}
        {stage === 'go' && (
          <div role="status" style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.3px' }}>
            지금 예매처에서 누르세요{lastOpen ? ` · ${lastOpen.name}` : ''}
          </div>
        )}
        {phase ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 13, color: '#BBBBBB' }}>{stage === 'imminent' ? '곧 열려요 · ' : '다음 예매 오픈 · '}{phase.name}</span>
            <span role="timer" aria-live="off" style={{
              fontSize: stage === 'imminent' ? (remainingMs <= 10000 ? 72 : 60) : 40, fontWeight: 700, letterSpacing: '-0.5px', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1,
            }}>
              {formatCountdown(remainingMs)}
            </span>
            <span style={{ fontSize: 12, color: '#999999' }}>{formatKstWall(phase.opensAt)} 오픈 · {clockLabel}</span>
          </div>
        ) : stage !== 'go' && (
          <div style={{ fontSize: 15, fontWeight: 600 }}>
            {ticket.phases.length ? '예매 오픈 일정이 모두 지났어요' : '예매 오픈 일정이 아직 없어요'}
          </div>
        )}
        {phase && remainingMs <= 10 * 60000 && (
          <button type="button" aria-pressed={sound} onClick={() => setSound((v) => !v)} style={{
            alignSelf: 'flex-start', minHeight: 36, padding: '0 12px', borderRadius: 999, border: '1px solid #3A3A3A', background: 'transparent',
            color: '#DDDDDD', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
          }}>
            {sound ? '🔔 오픈 순간 소리 켜짐' : '🔕 오픈 순간 소리 켜기'}
          </button>
        )}
        {ticket.phases.length > 0 && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {ticket.phases.map((p, i) => {
              // 단계는 오픈 순 — 다음 단계보다 앞이면 지난 것(다음 단계가 없으면 모두 지남)
              const nextIndex = phase ? ticket.phases.findIndex((x) => x.id === phase.id) : ticket.phases.length;
              const isNext = i === nextIndex;
              const passed = i < nextIndex;
              return (
                <li key={p.id} style={{
                  padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600,
                  background: isNext ? '#FFFFFF' : '#262626', color: isNext ? COLORS.darkOnAccent : passed ? '#8A8A8A' : '#DDDDDD',
                  textDecoration: passed ? 'line-through' : 'none',
                }}>
                  {p.name} {formatKstWall(p.opensAt)}{passed ? ' · 지남' : ''}
                </li>
              );
            })}
          </ul>
        )}
        {!bigOpen && openButton}
        {!ticket.url && ticket.vendor && <span style={{ fontSize: 13, color: '#BBBBBB' }}>예매처 · {ticket.vendor}</span>}
      </div>

      {loggedIn && (ticket.canPlan || ticket.canNudge) && (
        <TicketManager gatheringId={gatheringId} ticket={ticket} serverMs={serverMs} onChanged={load} />
      )}

      <div style={{ background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 16, marginTop: 10, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {(stage === 'go' || stage === 'after') && (
          <div id="ticket-result" style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 12, borderBottom: `1px solid ${COLORS.border}` }}>
            {ticket.canPlan && (
              <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <legend style={{ fontSize: 14, fontWeight: 700, color: COLORS.text, padding: 0, marginBottom: 8 }}>내 예매 결과</legend>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {([null, 'GOT', 'WAITING', 'FAILED'] as (TicketResultState | null)[]).map((st) => {
                    const on = resultDraft ? st === 'GOT' : (myResult?.state ?? null) === st;
                    return (
                      <button key={st ?? 'NONE'} type="button" aria-pressed={on} disabled={saving} onClick={() => pickResult(st)} style={{
                        minHeight: 40, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: saving ? 'default' : 'pointer', fontFamily: 'inherit',
                        border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : COLORS.surface, color: on ? '#FFFFFF' : COLORS.text,
                      }}>
                        {st ? RESULT_LABELS[st] : '아직'}
                      </button>
                    );
                  })}
                </div>
                {resultDraft && (
                  <form onSubmit={(e) => { e.preventDefault(); const d = resultDraft; setResultDraft(null); savePlan({ result: { state: 'GOT', zone: d.zone.trim() || null, count: d.count } }, { result: { state: 'GOT', zone: d.zone.trim() || null, count: d.count }, booked: true }); }}
                    style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 160px', fontSize: 12, color: COLORS.textSecondary }}>
                      구역·좌석
                      <input value={resultDraft.zone} maxLength={40} placeholder="예: 플로어 A구역 12열"
                        onChange={(e) => setResultDraft({ ...resultDraft, zone: e.target.value })}
                        style={{ height: 40, borderRadius: 10, border: `1px solid ${COLORS.border}`, padding: '0 10px', fontSize: 14, fontFamily: 'inherit', color: COLORS.text, background: COLORS.surface, minWidth: 0 }} />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, width: 84, fontSize: 12, color: COLORS.textSecondary }}>
                      매수
                      <select value={resultDraft.count} onChange={(e) => setResultDraft({ ...resultDraft, count: Number(e.target.value) })}
                        style={{ height: 40, borderRadius: 10, border: `1px solid ${COLORS.border}`, padding: '0 8px', fontSize: 14, fontFamily: 'inherit', color: COLORS.text, background: COLORS.surface }}>
                        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}장</option>)}
                      </select>
                    </label>
                    <button type="submit" style={{ alignSelf: 'flex-end', height: 40, padding: '0 16px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#FFFFFF', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                      저장
                    </button>
                  </form>
                )}
                {!resultDraft && myResult?.state === 'GOT' && (myResult.zone || myResult.count) && (
                  <span style={{ fontSize: 13, color: COLORS.textSecondary }}>{[myResult.zone, myResult.count ? `${myResult.count}장` : null].filter(Boolean).join(' · ')}</span>
                )}
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: COLORS.textSecondary, minHeight: 36 }}>
                  <input type="checkbox" style={{ accentColor: COLORS.primary, width: 18, height: 18 }} checked={!!ticket.myPlan?.shared} onChange={(e) => savePlan({ shared: e.target.checked }, { shared: e.target.checked })} />
                  모임원에게 내 이름·결과·1순위 구역 보이기
                </label>
              </fieldset>
            )}
            <div style={{ fontSize: 14, color: COLORS.text }}>
              참여자 {ticket.participantCount}명{anyResult
                ? <> · 됐어요 <strong>{counts.got}</strong> · 취소표 대기 {counts.waiting} · 실패 {counts.failed}</>
                : ' · 아직 결과를 적은 사람이 없어요'}
            </div>
            {ticket.results.length > 0 && (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {ticket.results.map((r, i) => (
                  <li key={`${r.name}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: COLORS.text, minWidth: 0 }}>
                    <span style={{ padding: '3px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700, flexShrink: 0,
                      background: r.state === 'GOT' ? COLORS.primary : COLORS.fill, color: r.state === 'GOT' ? '#FFFFFF' : COLORS.textSecondary }}>
                      {RESULT_LABELS[r.state]}
                    </span>
                    <span style={{ fontWeight: 600, flexShrink: 0 }}>{r.name}{r.mine ? ' (나)' : ''}</span>
                    {r.state === 'GOT' && (r.zone || r.count) && (
                      <span style={{ color: COLORS.textSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {[r.zone, r.count ? `${r.count}장` : null].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {nextPhase && (stage === 'prepare' || stage === 'after') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 12, borderBottom: `1px solid ${COLORS.border}` }}>
            {ticket.canPlan && (alertsOn ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>🔔 오픈 알림 켜짐</span>
                <span style={{ fontSize: 13, color: COLORS.textSecondary }}>{alertText}</span>
                <button type="button" aria-expanded={editAlerts} onClick={() => setEditAlerts((v) => !v)} style={{
                  marginLeft: 'auto', minHeight: 36, padding: '0 10px', border: 'none', background: 'transparent', color: COLORS.text,
                  fontSize: 13, fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit',
                }}>
                  {editAlerts ? '닫기' : '시점 바꾸기'}
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => { saveAlerts(ALL_ALERTS); setEditAlerts(false); }} style={{
                height: 48, borderRadius: 999, border: 'none', background: COLORS.primary, color: '#FFFFFF',
                fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
              }}>
                🔔 오픈 알림 받기
              </button>
            ))}
            {ticket.canPlan && alertsOn && editAlerts && (
              <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <legend style={{ fontSize: 12, color: COLORS.textSecondary, marginBottom: 6, padding: 0 }}>알림 받을 시점 (예매 단계마다)</legend>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {ALERTS.map((a) => {
                    const on = alerts.includes(a.key);
                    return (
                      <button key={a.key} type="button" aria-pressed={on}
                        onClick={() => saveAlerts(on ? alerts.filter((k) => k !== a.key) : ALL_ALERTS.filter((k) => k === a.key || alerts.includes(k)))}
                        style={{
                          minHeight: 40, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                          border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : COLORS.surface, color: on ? '#FFFFFF' : COLORS.text,
                        }}>
                        {on ? '✓ ' : ''}{a.label}
                      </button>
                    );
                  })}
                </div>
                <button type="button" onClick={() => { saveAlerts([]); setEditAlerts(false); }} style={{
                  alignSelf: 'flex-start', minHeight: 36, padding: '0 4px', border: 'none', background: 'transparent',
                  color: COLORS.dangerText, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                }}>
                  알림 모두 끄기
                </button>
              </fieldset>
            )}
            {!ticket.canPlan && (
              <span style={{ fontSize: 13, color: COLORS.textSecondary }}>참여 신청하면 예매가 열리기 전에 알려 드려요.</span>
            )}
            <AddToCalendarButton
              label="📅 오픈 시각을 캘린더에 추가"
              event={{
                type: 'ticket', targetId: nextPhase.id, title: `🎫 ${nextPhase.name} 예매 오픈`,
                start: nextPhase.opensAt!, end: plus30(nextPhase.opensAt!), allDay: false,
                location: ticket.vendor, description: ticket.url, path: `/gatherings/${gatheringId}`,
              }}
            />
          </div>
        )}
        {ticket.canPlan && nextPhase && (stage === 'prepare' || stage === 'imminent') && (
          <fieldset style={{ border: 'none', margin: 0, padding: '0 0 12px', borderBottom: `1px solid ${COLORS.border}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <legend style={{ fontSize: 14, fontWeight: 700, color: COLORS.text, padding: 0, marginBottom: 8 }}>
              예매 준비 {checklist.filter((c) => done.includes(c.key)).length}/{checklist.length}
            </legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6 }}>
              {checklist.map((c) => {
                const on = done.includes(c.key);
                return (
                  <button key={c.key} type="button" aria-pressed={on} title={c.hint} onClick={() => toggleCheck(c.key)} style={{
                    minHeight: 40, padding: '0 12px', borderRadius: 12, textAlign: 'left', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                    border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.fill : COLORS.surface, color: on ? COLORS.text : COLORS.textSecondary,
                  }}>
                    {on ? '✓ ' : '○ '}{c.label}
                  </button>
                );
              })}
            </div>
            {stage === 'imminent' && checklist.some((c) => !done.includes(c.key)) && (
              <span role="status" style={{ fontSize: 12, color: COLORS.dangerText }}>
                아직 안 한 준비: {checklist.filter((c) => !done.includes(c.key)).map((c) => c.label).join(' · ')}
              </span>
            )}
          </fieldset>
        )}
        {(stage === 'prepare' || stage === 'imminent') && (
          <div style={{ fontSize: 14, color: COLORS.text }}>
            참여자 {ticket.participantCount}명{ticket.bookedCount ? <> 중 <strong>{ticket.bookedCount}명</strong> 예매했어요</> : ''}
          </div>
        )}
        {ticket.zoneDemand.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12, color: COLORS.textSecondary }}>함께 노리는 1순위 구역</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {ticket.zoneDemand.map((z) => (
                <span key={z.zone} style={{ padding: '6px 10px', borderRadius: 999, background: COLORS.fill, fontSize: 13, color: COLORS.text }}>
                  {z.zone} · {z.count}명
                </span>
              ))}
            </div>
          </div>
        )}
        {ticket.canPlan ? (
          <Link to={`/gatherings/${gatheringId}/ticket`} style={{
            height: 44, borderRadius: 999, background: stage === 'prepare' ? COLORS.primary : COLORS.fill, color: stage === 'prepare' ? '#FFFFFF' : COLORS.text,
            fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none',
          }}>
            내 좌석 우선순위{ticket.myPlan?.items.length ? ` (${ticket.myPlan.items.length})` : ''}
          </Link>
        ) : (
          <span style={{ fontSize: 13, color: COLORS.textSecondary }}>
            {loggedIn ? '참여 신청하면 내 좌석 우선순위를 적어 둘 수 있어요.' : '로그인하고 참여 신청하면 내 좌석 우선순위를 적어 둘 수 있어요.'}
          </span>
        )}
        {err && <span role="alert" style={{ fontSize: 12, color: COLORS.dangerText }}>{err}</span>}
      </div>
    </section>
  );
}
