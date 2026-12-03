import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TicketAlertKind, TicketSummary } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import useTicketClock from '../../hooks/useTicketClock';
import { formatCountdown, formatKstWall } from '../../utils/serverClock';
import AddToCalendarButton from '../calendar/AddToCalendarButton';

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

  const { phase, remainingMs } = useTicketClock(ticket, receivedAt);

  if (failed) return null;
  if (!ticket) {
    return <div aria-hidden="true" style={{ height: 180, borderRadius: 20, background: COLORS.fill, marginBottom: 20 }} />;
  }

  async function toggleBooked() {
    if (!ticket?.myPlan) return;
    setSaving(true); setErr('');
    try {
      await gatheringApi.saveSeatPlan(gatheringId, { booked: !ticket.myPlan.booked });
      load();
    } catch (e) {
      setErr(e?.response?.data?.message || '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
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
      setErr(e?.response?.data?.message || '알림 설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  }

  const alerts = ticket.myPlan?.alerts ?? [];
  const alertsOn = alerts.length > 0;
  const alertText = ALERTS.filter((a) => alerts.includes(a.key)).map((a) => a.label).join(' · ');
  const nextPhase = phase && phase.opensAt ? phase : null;

  const soon = phase != null && remainingMs <= 10 * 60000;
  return (
    <section aria-label="예매 오픈" style={{ marginBottom: 20 }}>
      <div style={{ background: COLORS.darkBg, color: '#FFFFFF', borderRadius: 20, padding: '20px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {phase ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 13, color: '#BBBBBB' }}>다음 예매 오픈 · {phase.name}</span>
            <span role="timer" aria-live="off" style={{ fontSize: 40, fontWeight: 700, letterSpacing: '-0.5px', fontVariantNumeric: 'tabular-nums' }}>
              {formatCountdown(remainingMs)}
            </span>
            <span style={{ fontSize: 12, color: '#999999' }}>{formatKstWall(phase.opensAt)} 오픈 · 서버 시각 기준 · 만든 사람이 적은 시각이에요</span>
          </div>
        ) : (
          <div style={{ fontSize: 15, fontWeight: 600 }}>
            {ticket.phases.length ? '예매 오픈 일정이 모두 지났어요' : '예매 오픈 일정이 아직 없어요'}
          </div>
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
        {ticket.url && (
          <a href={ticket.url} target="_blank" rel="noopener noreferrer"
            style={{ height: 48, borderRadius: 999, background: soon ? '#FFFFFF' : '#262626', color: soon ? COLORS.darkOnAccent : '#FFFFFF',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, textDecoration: 'none' }}>
            예매처 열기{ticket.vendor ? ` (${ticket.vendor})` : ''} ↗
          </a>
        )}
        {!ticket.url && ticket.vendor && <span style={{ fontSize: 13, color: '#BBBBBB' }}>예매처 · {ticket.vendor}</span>}
      </div>

      <div style={{ background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 16, marginTop: 10, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {nextPhase && (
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
                  color: COLORS.danger, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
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
        <div style={{ fontSize: 14, color: COLORS.text }}>
          참여자 {ticket.participantCount}명 중 <strong>{ticket.bookedCount}명</strong> 예매했어요
        </div>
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
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link to={`/gatherings/${gatheringId}/ticket`} style={{
              flex: '1 1 160px', height: 44, borderRadius: 999, background: COLORS.primary, color: '#FFFFFF', fontSize: 14, fontWeight: 700,
              display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none',
            }}>
              내 좌석 우선순위{ticket.myPlan?.items.length ? ` (${ticket.myPlan.items.length})` : ''}
            </Link>
            <button type="button" aria-pressed={!!ticket.myPlan?.booked} disabled={saving} onClick={toggleBooked} style={{
              flex: '1 1 120px', height: 44, borderRadius: 999, fontSize: 14, fontWeight: 600, cursor: saving ? 'default' : 'pointer', fontFamily: 'inherit',
              border: `1px solid ${ticket.myPlan?.booked ? COLORS.primary : COLORS.border}`,
              background: ticket.myPlan?.booked ? COLORS.fill : COLORS.surface, color: COLORS.text,
            }}>
              {ticket.myPlan?.booked ? '✓ 예매했어요' : '예매했어요'}
            </button>
          </div>
        ) : (
          <span style={{ fontSize: 13, color: COLORS.textSecondary }}>
            {loggedIn ? '참여 신청하면 내 좌석 우선순위를 적어 둘 수 있어요.' : '로그인하고 참여 신청하면 내 좌석 우선순위를 적어 둘 수 있어요.'}
          </span>
        )}
        {err && <span role="alert" style={{ fontSize: 12, color: COLORS.danger }}>{err}</span>}
      </div>
    </section>
  );
}
