import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import { EASE_OUT } from '../constants/animations';
import gatheringApi from '../services/gatheringApi';
import useAuthStore from '../store/authStore';
import GatheringFeed from '../components/gathering/GatheringFeed';
import PlacePollCard from '../components/gathering/PlacePollCard';
import FieldModeBar from '../components/gathering/FieldModeBar';
import OutingRoll from '../components/gathering/OutingRoll';
import LightForecast from '../components/gathering/LightForecast';
import ColorHuntCard from '../components/gathering/ColorHuntCard';
import useFlag from '../hooks/useFlag';
import AiRecommendationCard from '../components/gathering/AiRecommendationCard';
import StoryStrip from '../components/gathering/StoryStrip';
import AddToCalendarButton from '../components/calendar/AddToCalendarButton';
import CapacityBar from '../components/gathering/CapacityBar';
import TicketHeroCard from '../components/gathering/TicketHeroCard';
import { confirmDialog } from '../utils/confirm';
import HelperPanel from '../components/gathering/HelperPanel';
import PhotoCreditsEntry from '../components/gathering/PhotoCreditsEntry';
import BestPhotoSection from '../components/gathering/BestPhotoSection';
import { defaultTab, HelperRole } from '../utils/helperCards';
import SuccessCheck from '../components/common/SuccessCheck';
import { apiErrorMessage } from '../utils/errorMessage';

/* ── 모달 등장 애니메이션 — 배경 페이드 + 카드 스케일업(scale(0)로 시작하지 않음) ── */
const MODAL_KEYFRAMES = `
  @keyframes gdp-backdrop-in { from { opacity: 0; } to { opacity: 1; } }
  @keyframes gdp-card-in {
    from { opacity: 0; transform: scale(0.97) translateY(4px); }
    to   { opacity: 1; transform: scale(1) translateY(0); }
  }
  @media (prefers-reduced-motion: reduce) {
    .gdp-modal-backdrop, .gdp-modal-card { animation: gdp-backdrop-in 0.15s ease both !important; transform: none !important; }
  }
`;
const modalBackdropAnim: React.CSSProperties = { animation: 'gdp-backdrop-in 0.15s ease both' };
const modalCardAnim: React.CSSProperties = { animation: `gdp-card-in 0.2s ${EASE_OUT} both` };

/* ── 상태 메타 ─────────────────────────────────────────── */
const STATUS_META = {
  RECRUITING:          { label: '모집중',   bg: COLORS.primaryLight, color: COLORS.primary },
  RECRUITMENT_CLOSED:  { label: '모집마감', bg: COLORS.surfaceDim,   color: COLORS.textMuted },
  SCHEDULED:           { label: '예정됨',  bg: COLORS.successTonal,  color: COLORS.success },
  ONGOING:             { label: '진행중',   bg: '#FFF6E5',            color: '#B45309' },
  ENDED:               { label: '종료됨',  bg: COLORS.surfaceDim,    color: COLORS.textMuted },
};

/* ── 날짜 포맷 ─────────────────────────────────────────── */
function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })
    + ' '
    + d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
}

/* ── 미참여 사유 선택 모달 ─────────────────────────────── */
const NOT_PARTICIPATING_REASONS = [
  { value: '일정이 맞지 않아요', label: '일정이 맞지 않아요' },
  { value: '장소가 멀어서요', label: '장소가 멀어서요' },
  { value: '개인 사정이 있어요', label: '개인 사정이 있어요' },
  { value: '직접 입력', label: '기타 (직접 입력)' },
];

function NotParticipatingModal({ participantCount, maxParticipants, onConfirm, onClose, loading }: { participantCount?: any; maxParticipants?: any; onConfirm?: (...args: any[]) => any; onClose?: (...args: any[]) => any; loading?: any }) {
  const [selected, setSelected] = useState('일정이 맞지 않아요');
  const [customReason, setCustomReason] = useState('');
  const isCustom = selected === '직접 입력';
  const finalReason = isCustom ? customReason.trim() : selected;

  return (
    <div className="gdp-modal-backdrop" style={{
      position: 'fixed', inset: 0, zIndex: 400,
      background: 'rgba(0,0,0,0.45)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 20,
      ...modalBackdropAnim,
    }} onClick={onClose}>
      <style>{MODAL_KEYFRAMES}</style>
      <div
        className="gdp-modal-card"
        onClick={e => e.stopPropagation()}
        style={{
          background: COLORS.surface,
          borderRadius: 20, padding: '24px 20px',
          width: '100%', maxWidth: 400,
          boxShadow: '0 16px 48px rgba(0,0,0,0.18)',
          ...modalCardAnim,
        }}
      >
        <h3 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 700, color: COLORS.text }}>
          미참여 사유
        </h3>
        <p style={{ margin: '0 0 18px', fontSize: 13, color: COLORS.textMuted }}>
          현재 {participantCount}/{maxParticipants}명 참여 중
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
          {NOT_PARTICIPATING_REASONS.map(r => (
            <label
              key={r.value}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '10px 14px', borderRadius: 10, cursor: 'pointer',
                border: `1px solid ${selected === r.value ? COLORS.primary : COLORS.border}`,
                background: selected === r.value ? COLORS.primaryLight : COLORS.surface,
                transition: 'all 0.12s',
              }}
            >
              <input
                type="radio"
                name="notReason"
                value={r.value}
                checked={selected === r.value}
                onChange={() => setSelected(r.value)}
                style={{ accentColor: COLORS.primary }}
              />
              <span style={{ fontSize: 14, color: COLORS.text }}>{r.label}</span>
            </label>
          ))}
        </div>

        {isCustom && (
          <textarea
            value={customReason}
            onChange={e => setCustomReason(e.target.value)}
            placeholder="사유를 입력해주세요 (최대 200자)"
            maxLength={200}
            rows={3}
            style={{
              width: '100%', padding: '10px 12px',
              border: `1px solid ${COLORS.border}`, borderRadius: 10,
              fontSize: 14, color: COLORS.text, background: COLORS.surface,
              resize: 'none', boxSizing: 'border-box', marginBottom: 14,
            }}
          />
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button
            onClick={onClose}
            style={{
              flex: 1, padding: '12px',
              background: COLORS.surfaceDim, border: `1px solid ${COLORS.border}`,
              borderRadius: 10, cursor: 'pointer',
              fontSize: 14, fontWeight: 600, color: COLORS.textSecondary,
            }}
          >
            취소
          </button>
          <button
            onClick={() => onConfirm(finalReason)}
            disabled={loading || (isCustom && !customReason.trim())}
            style={{
              flex: 1, padding: '12px',
              background: loading ? COLORS.textHint : COLORS.primary,
              border: 'none', borderRadius: 10,
              cursor: loading ? 'not-allowed' : 'pointer',
              fontSize: 14, fontWeight: 700, color: '#fff',
            }}
          >
            {loading ? '처리 중...' : '미참여 확인'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 참여 확인 모달 ────────────────────────────────────── */
function ParticipateConfirmModal({ participantCount, maxParticipants, onConfirm, onClose, loading }: { participantCount?: any; maxParticipants?: any; onConfirm?: (...args: any[]) => any; onClose?: (...args: any[]) => any; loading?: any }) {
  const spotsLeft = maxParticipants - participantCount;
  const willWait = spotsLeft <= 0;
  return (
    <div className="gdp-modal-backdrop" style={{
      position: 'fixed', inset: 0, zIndex: 400,
      background: 'rgba(0,0,0,0.45)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 20,
      ...modalBackdropAnim,
    }} onClick={onClose}>
      <style>{MODAL_KEYFRAMES}</style>
      <div
        className="gdp-modal-card"
        onClick={e => e.stopPropagation()}
        style={{
          background: COLORS.surface,
          borderRadius: 20, padding: '24px 20px',
          width: '100%', maxWidth: 380,
          boxShadow: '0 16px 48px rgba(0,0,0,0.18)',
          ...modalCardAnim,
        }}
      >
        <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, color: COLORS.text }}>
          모임 참여
        </h3>
        <p style={{ margin: '0 0 6px', fontSize: 14, color: COLORS.textSecondary }}>
          현재 참여 인원 <strong>{participantCount}/{maxParticipants}명</strong>
        </p>
        {willWait ? (
          <p style={{ margin: '0 0 20px', fontSize: 13, color: '#B45309', background: '#FFF6E5', padding: '10px 12px', borderRadius: 10 }}>
            현재 정원이 가득 찼습니다. 참여하면 대기자 명단에 등록됩니다.
          </p>
        ) : (
          <p style={{ margin: '0 0 20px', fontSize: 13, color: COLORS.textMuted }}>
            남은 자리 {spotsLeft}명 · 참여 후 취소할 수 있습니다
          </p>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onClose} style={{
            flex: 1, padding: '12px', background: COLORS.surfaceDim,
            border: `1px solid ${COLORS.border}`, borderRadius: 10,
            cursor: 'pointer', fontSize: 14, fontWeight: 600, color: COLORS.textSecondary,
          }}>
            취소
          </button>
          <button onClick={onConfirm} disabled={loading} style={{
            flex: 1, padding: '12px',
            background: loading ? COLORS.textHint : COLORS.primary,
            border: 'none', borderRadius: 10,
            cursor: loading ? 'not-allowed' : 'pointer',
            fontSize: 14, fontWeight: 700, color: '#fff',
          }}>
            {loading ? '처리 중...' : '참여하기'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── 모집 마감 확인 ────────────────────────────────────── */
function CloseRecruitmentButton({ onClose }: { onClose?: (...args: any[]) => any }) {
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);

  if (confirming) {
    return (
      <div style={{
        display: 'flex', gap: 8, alignItems: 'center',
        padding: '12px 14px', borderRadius: 10,
        background: COLORS.dangerTonal, border: `1px solid ${COLORS.danger}`,
      }}>
        <span style={{ fontSize: 13, color: COLORS.dangerText, flex: 1 }}>
          정말 모집을 마감하시겠습니까?
        </span>
        <button
          onClick={() => setConfirming(false)}
          style={{ padding: '6px 12px', borderRadius: 8, border: `1px solid ${COLORS.border}`, background: COLORS.surface, cursor: 'pointer', fontSize: 13, color: COLORS.textSecondary }}
        >
          취소
        </button>
        <button
          onClick={async () => {
            setLoading(true);
            await onClose();
            setLoading(false);
            setConfirming(false);
          }}
          disabled={loading}
          style={{ padding: '6px 14px', borderRadius: 8, border: 'none', background: COLORS.dangerDark, cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#fff' }}
        >
          {loading ? '처리 중...' : '마감'}
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={() => setConfirming(true)}
      style={{
        padding: '10px 18px', borderRadius: 10,
        background: COLORS.dangerTonal, border: `1px solid ${COLORS.danger}`,
        color: COLORS.dangerText, cursor: 'pointer',
        fontSize: 14, fontWeight: 700, transition: 'all 0.12s',
      }}
    >
      모집 마감
    </button>
  );
}

/* ── GatheringDetailPage ───────────────────────────────── */
export default function GatheringDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore(s => s.user);
  const [searchParams, setSearchParams] = useSearchParams();
  // 카나리 예시 — CANARY="colorHunt=5"로 일부 회원에게만 (기본 100%)
  const colorHuntOn = useFlag('colorHunt', true);
  // 출사 준비 도구 펼침 — 한 번 펼치면 다음에도 펼친 채
  const [toolsOpen, setToolsOpen] = useState(() => {
    try { return localStorage.getItem('gathering_tools_open') === '1'; } catch { return false; }
  });
  const toggleTools = () => setToolsOpen(v => {
    try { localStorage.setItem('gathering_tools_open', v ? '0' : '1'); } catch { /* 저장 못 해도 화면은 바뀜 */ }
    return !v;
  });

  const [gathering, setGathering] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 이번 세션에서의 참여 상태 (optimistic)
  const [myStatus, setMyStatus] = useState(null); // null | 'PARTICIPATING' | 'WAITING' | 'NOT_PARTICIPATING'

  const [showParticipateModal, setShowParticipateModal] = useState(false);
  const [showNotParticipateModal, setShowNotParticipateModal] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const promptKey = `calendar_prompt_dismissed_${id}`;
  const [calendarPromptDismissed, setCalendarPromptDismissed] = useState(() => {
    try { return sessionStorage.getItem(promptKey) === '1'; } catch { return false; }
  });
  function dismissCalendarPrompt() {
    setCalendarPromptDismissed(true);
    try { sessionStorage.setItem(promptKey, '1'); } catch { /* 저장 못 해도 이번 화면에선 닫힘 */ }
  }

  const load = useCallback(() => {
    setLoading(true);
    gatheringApi.getDetail(id)
      .then(data => setGathering(data))
      .catch(() => setError('모임 정보를 불러오지 못했습니다.'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // 내 자리(참여·대기)는 상세 응답에 없어서 내 모임 목록에서 찾는다 — 새로고침해도 참여 상태가 유지된다
  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    gatheringApi.getMy()
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res) ? res : [];
        const mine = list.find((g) => String(g.id) === String(id));
        if (mine && (mine.myStatus === 'PARTICIPATING' || mine.myStatus === 'WAITING')) {
          setMyStatus((prev) => prev ?? mine.myStatus);
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [id, user]);

  if (loading) {
    return (
      <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: COLORS.textMuted, fontSize: 14 }}>불러오는 중...</div>
      </div>
    );
  }

  if (error || !gathering) {
    return (
      <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg, padding: '40px 20px', textAlign: 'center' }}>
        <div style={{ color: COLORS.dangerText, fontSize: 14, marginBottom: 16 }}>
          {error || '모임을 찾을 수 없습니다.'}
        </div>
        <button onClick={() => navigate('/gatherings')} style={{
          padding: '9px 18px', borderRadius: 10, border: `1px solid ${COLORS.border}`,
          background: COLORS.surface, cursor: 'pointer', fontSize: 14, color: COLORS.textSecondary,
        }}>
          목록으로
        </button>
      </div>
    );
  }

  const statusMeta = STATUS_META[gathering.status] || STATUS_META.RECRUITING;
  const isCreator = user && gathering.createdBy === user.id;
  const isRecruiting = gathering.status === 'RECRUITING';
  const isClosed = ['RECRUITMENT_CLOSED', 'SCHEDULED'].includes(gathering.status);
  const isActiveOrEnded = ['ONGOING', 'ENDED'].includes(gathering.status);
  const isPerformance = gathering.category === 'PERFORMANCE';
  // 이야기 | 정보 탭 — 참여·대기·모임장은 이야기, 아니면 정보. 고른 탭은 ?tab=으로 유지(PLANNING_gathering-helper.md 3-1)
  const role: HelperRole = isCreator ? 'CREATOR' : myStatus === 'PARTICIPATING' ? 'PARTICIPATING' : myStatus === 'WAITING' ? 'WAITING' : 'NONE';
  const tabParam = searchParams.get('tab');
  const tab = tabParam === 'story' || tabParam === 'info' ? tabParam : defaultTab(role);
  const selectTab = (t: 'story' | 'info') => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', t);
    setSearchParams(next, { replace: true });
  };
  const goFeed = () => {
    selectTab('story');
    window.setTimeout(() => {
      const el = document.getElementById('gathering-feed');
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }, 50);
  };
  const calendarEvent = {
    type: 'gathering' as const, targetId: gathering.id, title: `${isPerformance ? '🎫' : '📷'} ${gathering.title}`,
    start: gathering.startDateTime, end: gathering.endDateTime, allDay: false, location: gathering.location,
    description: gathering.preparationNote ? `준비물: ${gathering.preparationNote}` : null, path: `/gatherings/${gathering.id}`,
  };

  /* ── 참여하기 ─────────────────────────────────────────── */
  async function handleParticipate() {
    setActionLoading(true);
    setActionMsg('');
    try {
      const res = await gatheringApi.respond(id, 'PARTICIPATING');
      const resultStatus = res?.status || 'PARTICIPATING';
      setMyStatus(resultStatus);
      if (resultStatus === 'WAITING') {
        setActionMsg('정원이 가득 찼습니다. 대기자 명단에 등록되었습니다.');
      }
      // 참여 확정은 아래 성공 체크 카드가 알려 준다
      // 카운트 갱신
      setGathering(prev => ({
        ...prev,
        participantCount: resultStatus === 'PARTICIPATING' ? prev.participantCount + 1 : prev.participantCount,
        waitingCount: resultStatus === 'WAITING' ? prev.waitingCount + 1 : prev.waitingCount,
      }));
    } catch (err) {
      setActionMsg(apiErrorMessage(err, '참여 신청 중 오류가 발생했습니다.'));
    } finally {
      setActionLoading(false);
      setShowParticipateModal(false);
    }
  }

  /* ── 미참여 ───────────────────────────────────────────── */
  async function handleNotParticipate(reason) {
    setActionLoading(true);
    setActionMsg('');
    try {
      await gatheringApi.respond(id, 'NOT_PARTICIPATING', reason);
      setMyStatus('NOT_PARTICIPATING');
      setActionMsg('미참여 처리되었습니다.');
    } catch (err) {
      setActionMsg(apiErrorMessage(err, '처리 중 오류가 발생했습니다.'));
    } finally {
      setActionLoading(false);
      setShowNotParticipateModal(false);
    }
  }

  /* ── 참여 취소 ─────────────────────────────────────────── */
  async function handleCancelParticipation() {
    if (!(await confirmDialog({ title: '참여를 취소할까요?', message: '대기자가 있으면 다음 순서로 자리가 넘어가요.', confirmLabel: '참여 취소', cancelLabel: '계속 참여', danger: true }))) return;
    setActionLoading(true);
    try {
      await gatheringApi.cancelParticipation(id);
      setMyStatus(null);
      setActionMsg('참여가 취소되었습니다.');
      setGathering(prev => ({
        ...prev,
        participantCount: Math.max(0, prev.participantCount - 1),
      }));
    } catch {
      setActionMsg('취소 중 오류가 발생했습니다.');
    } finally {
      setActionLoading(false);
    }
  }

  /* ── 모집 공유 — 휴대폰은 공유 시트, 아니면 링크 복사 ── */
  async function handleShare() {
    const url = window.location.href;
    try {
      if (navigator.share) { await navigator.share({ title: gathering.title, url }); return; }
      await navigator.clipboard.writeText(url);
      setActionMsg('모임 링크를 복사했어요. 단톡방에 붙여 넣어 보세요.');
    } catch (e) {
      if (e?.name !== 'AbortError') setActionMsg('링크를 복사하지 못했어요. 주소창의 주소를 복사해 주세요.');
    }
  }

  /* ── 모집 마감 ─────────────────────────────────────────── */
  async function handleCloseRecruitment() {
    try {
      await gatheringApi.closeRecruitment(id);
      setGathering(prev => ({ ...prev, status: 'RECRUITMENT_CLOSED' }));
      setActionMsg('모집이 마감되었습니다.');
    } catch {
      setActionMsg('모집 마감 중 오류가 발생했습니다.');
    }
  }

  return (
    <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg, paddingBottom: 80 }}>
      <div style={{ maxWidth: 720, margin: '0 auto', padding: '20px 20px 0' }}>

        {/* 뒤로가기 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <button
            onClick={() => navigate(-1)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: COLORS.textSecondary, padding: 4, lineHeight: 1 }}
            aria-label="뒤로가기"
          >
            ←
          </button>
          {isCreator && (
            <Link to={`/gatherings/${id}/edit`} style={{
              padding: '7px 14px', borderRadius: 9,
              border: `1px solid ${COLORS.border}`,
              color: COLORS.textSecondary, fontSize: 13, fontWeight: 600,
              textDecoration: 'none', background: COLORS.surface,
            }}>
              수정
            </Link>
          )}
        </div>
      </div>

      {/* 썸네일 */}
      {gathering.thumbnailUrl && (
        <div style={{ width: '100%', maxWidth: 720, margin: '0 auto', aspectRatio: '16/7', overflow: 'hidden' }}>
          <img
            src={gathering.thumbnailUrl}
            alt={gathering.title}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            onError={e => { (e.target as HTMLElement).parentElement.style.display = 'none'; }}
          />
        </div>
      )}

      <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 20px' }}>

        {/* 공연·전시 모임 — 예매 오픈 카운트다운이 맨 위 */}
        {isPerformance && <div style={{ marginTop: 20 }}><TicketHeroCard gatheringId={gathering.id} loggedIn={!!user} /></div>}

        {/* 정보 카드 */}
        <div style={{
          background: COLORS.surface, border: `1px solid ${COLORS.border}`,
          borderRadius: 16, padding: '20px', marginTop: 20, marginBottom: 20,
        }}>
          {/* 상태 배지 */}
          <div style={{ marginBottom: 10 }}>
            <span style={{
              padding: '4px 10px', borderRadius: 99,
              background: statusMeta.bg, color: statusMeta.color,
              fontSize: 12, fontWeight: 700,
            }}>
              {statusMeta.label}
            </span>
            {isPerformance && (
              <span style={{ marginLeft: 6, padding: '4px 10px', borderRadius: 99, background: COLORS.fill, color: COLORS.text, fontSize: 12, fontWeight: 700 }}>
                공연·전시
              </span>
            )}
            {gathering.beginnerFriendly && (
              <span style={{ marginLeft: 6, padding: '4px 10px', borderRadius: 99, background: COLORS.successTonal, color: COLORS.successText, fontSize: 12, fontWeight: 700 }}>
                초보 환영
              </span>
            )}
          </div>

          <h1 style={{ margin: '0 0 16px', fontSize: 22, fontWeight: 700, color: COLORS.text, lineHeight: 1.35 }}>
            {gathering.title}
          </h1>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <InfoRow icon="📅" label="일시">
              {formatDateTime(gathering.startDateTime)} ~ {new Date(gathering.endDateTime).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
            </InfoRow>
            <InfoRow icon="📍" label={isPerformance ? '공연장' : '장소'}>
              {gathering.location}
            </InfoRow>
            <InfoRow icon="👥" label="참여 인원">
              <CapacityBar count={gathering.participantCount} max={gathering.maxParticipants} min={gathering.minParticipants} waiting={gathering.waitingCount} recruiting={gathering.status === 'RECRUITING'} />
            </InfoRow>
            {isRecruiting && (
              <InfoRow icon="⏰" label="모집 마감">
                {formatDate(gathering.recruitmentEndDateTime)}
              </InfoRow>
            )}
            {gathering.fee && (
              <InfoRow icon="💰" label="참가비">{gathering.fee}</InfoRow>
            )}
            {gathering.shootTheme && (
              <InfoRow icon="🎨" label="촬영 테마">{gathering.shootTheme}</InfoRow>
            )}
          </div>
          {gathering.status !== 'ENDED' && (
            <div style={{ marginTop: 14 }}>
              <AddToCalendarButton event={calendarEvent} />
            </div>
          )}
        </div>

        {/* 인물 촬영 동의 안내 (고정) */}
        {gathering.portraitConsentRule && (
          <div role="note" style={{
            display: 'flex', gap: 10, alignItems: 'flex-start', padding: '14px 16px', marginBottom: 20,
            borderRadius: 14, background: COLORS.surfaceDim, border: `1px solid ${COLORS.border}`,
          }}>
            <span aria-hidden="true" style={{ fontSize: 18 }}>🤝</span>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: COLORS.textSecondary }}>
              <strong style={{ color: COLORS.text }}>사람을 찍을 땐 먼저 동의를 받아 주세요.</strong> 모델이 아닌 행인·참여자도 마찬가지예요.
              얼굴이 나온 사진을 올리기 전에 한 번 더 물어봐 주세요.
            </p>
          </div>
        )}

        {/* 지금 할 일 — 참여·모임장 버튼을 정보 카드 바로 아래로(예전엔 소개글 아래 맨 끝) */}
        {/* 액션 메시지 */}
        {actionMsg && (
          <div style={{
            padding: '12px 16px', borderRadius: 10, marginBottom: 16,
            background: /오류|못했/.test(actionMsg) ? COLORS.dangerTonal : COLORS.successTonal,
            color: /오류|못했/.test(actionMsg) ? COLORS.dangerText : COLORS.successText,
            fontSize: 14,
          }}>
            {actionMsg}
          </div>
        )}

        {/* ── RECRUITING: 참여 액션 영역 ─────────────────── */}
        {isRecruiting && user && !isCreator && (
          <div style={{
            background: COLORS.surface, border: `1px solid ${COLORS.border}`,
            borderRadius: 16, padding: '20px', marginBottom: 20,
          }}>
            {myStatus === null && (
              <div style={{ display: 'flex', gap: 12 }}>
                <ParticipateButton onClick={() => setShowParticipateModal(true)} />
                <NotParticipateButton onClick={() => setShowNotParticipateModal(true)} />
              </div>
            )}
            {(myStatus === 'PARTICIPATING' || myStatus === 'WAITING') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {myStatus === 'WAITING' ? (
                  <div style={{
                    padding: '12px 14px', borderRadius: 10, background: '#FFF6E5', color: '#B45309', fontSize: 14, fontWeight: 600,
                  }}>
                    ⏳ 대기자 명단에 등록되었습니다
                  </div>
                ) : (
                  <SuccessCheck title="참여했어요">모임 전날 알림을 보내 드릴게요.</SuccessCheck>
                )}
                {myStatus === 'PARTICIPATING' && !calendarPromptDismissed && (
                  <div role="status" style={{
                    display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px', borderRadius: 12,
                    background: COLORS.primaryLight, border: `1px solid ${COLORS.primaryTonal}`,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: COLORS.text }}>참여 확정! 캘린더에도 넣어 둘까요?</span>
                      <button type="button" aria-label="캘린더 안내 닫기" onClick={dismissCalendarPrompt}
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 15, color: COLORS.textSecondary }}>✕</button>
                    </div>
                    <span style={{ fontSize: 13, color: COLORS.textSecondary }}>시작 1시간 전에 캘린더 앱이 알려 줘요.</span>
                    <div><AddToCalendarButton event={calendarEvent} /></div>
                  </div>
                )}
                <button
                  onClick={handleCancelParticipation}
                  disabled={actionLoading}
                  style={{
                    padding: '9px 16px', borderRadius: 9,
                    border: `1px solid ${COLORS.border}`,
                    background: COLORS.surface, cursor: 'pointer',
                    fontSize: 13, fontWeight: 600, color: COLORS.textSecondary,
                  }}
                >
                  참여 취소
                </button>
              </div>
            )}
            {myStatus === 'NOT_PARTICIPATING' && (
              <div style={{
                padding: '12px 14px', borderRadius: 10,
                background: COLORS.surfaceDim,
                color: COLORS.textMuted, fontSize: 14,
              }}>
                미참여로 응답했습니다
              </div>
            )}
          </div>
        )}

        {/* ── 생성자 액션 영역 ─────────────────────────── */}
        {isCreator && isRecruiting && (
          <div style={{
            background: COLORS.surface, border: `1px solid ${COLORS.border}`,
            borderRadius: 16, padding: '20px', marginBottom: 20,
          }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link
                to={`/gatherings/${id}/manage`}
                style={{
                  padding: '10px 18px', borderRadius: 10,
                  background: COLORS.primaryLight, border: 'none',
                  color: COLORS.primary, fontSize: 14, fontWeight: 700,
                  textDecoration: 'none', display: 'inline-block',
                }}
              >
                참여자 관리
              </Link>
              <button type="button" onClick={handleShare} style={{
                padding: '10px 18px', borderRadius: 10, border: `1px solid ${COLORS.border}`,
                background: COLORS.surface, color: COLORS.text, fontSize: 14, fontWeight: 700, cursor: 'pointer',
              }}>
                모집 공유하기
              </button>
              <CloseRecruitmentButton onClose={handleCloseRecruitment} />
            </div>
            <p style={{ margin: '12px 0 0', fontSize: 13, color: COLORS.textSecondary }}>
              지금 할 일 · 모집 마감 {formatDate(gathering.recruitmentEndDateTime)}까지 사람을 모아 보세요.
            </p>
          </div>
        )}

        <div id="gathering-field" style={{ scrollMarginTop: 80 }}>
          <FieldModeBar gathering={gathering} canManage={!!(isCreator || user?.authority === 'WM' || user?.authority === 'SA')} onChanged={load} />
        </div>

        {/* ── 이야기 | 정보 ─────────────────────────────── */}
        <div role="tablist" aria-label="모임 보기" style={{ display: 'flex', gap: 20, borderBottom: `1px solid ${COLORS.border}`, marginBottom: 20 }}>
          {([['story', '이야기'], ['info', '정보']] as const).map(([key, label]) => {
            const on = tab === key;
            return (
              <button
                key={key} id={`gdp-tab-${key}`} type="button" role="tab" aria-selected={on} aria-controls={`gdp-panel-${key}`} tabIndex={on ? 0 : -1}
                className="gdp-tab"
                onClick={() => selectTab(key)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  e.preventDefault();
                  const other = key === 'story' ? 'info' : 'story';
                  selectTab(other);
                  document.getElementById(`gdp-tab-${other}`)?.focus();
                }}
                style={{
                  minHeight: 44, padding: '0 2px', border: 'none', background: 'transparent', cursor: 'pointer', marginBottom: -1,
                  borderBottom: `2px solid ${on ? COLORS.text : 'transparent'}`,
                  fontSize: 15, fontWeight: on ? 800 : 600, color: on ? COLORS.text : COLORS.textMuted,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        <style>{`.gdp-tab:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }`}</style>

        {tab === 'story' ? (
          <div role="tabpanel" id="gdp-panel-story" aria-labelledby="gdp-tab-story">
            <HelperPanel gathering={gathering} role={role} user={user} />
            {user && isActiveOrEnded && (role === 'CREATOR' || role === 'PARTICIPATING') && (
              <PhotoCreditsEntry gatheringId={gathering.id} userId={user.id} />
            )}
            {gathering.status === 'ENDED' && <BestPhotoSection gatheringId={gathering.id} />}
            {isActiveOrEnded ? (
              <div id="gathering-feed" style={{ scrollMarginTop: 80 }}>
                <StoryStrip gatheringId={gathering.id} user={user} canCreate={!!user} />
                <GatheringFeed
                  gatheringId={id}
                  status={gathering.status}
                  isParticipating={myStatus === 'PARTICIPATING' || !!isCreator}
                  currentUser={user}
                />
                {gathering.status === 'ENDED' && (
                  <div style={{ textAlign: 'center', marginBottom: 20 }}>
                    <Link
                      to={`/gatherings/${id}/album`}
                      style={{
                        display: 'inline-block',
                        padding: '10px 24px', borderRadius: 10,
                        background: COLORS.primaryLight,
                        border: `1px solid ${COLORS.primaryTonal}`,
                        color: COLORS.primary, fontSize: 14, fontWeight: 700,
                        textDecoration: 'none',
                      }}
                    >
                      사진 앨범 보기
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <div style={{
                padding: '28px 20px', borderRadius: 16, marginBottom: 20, textAlign: 'center',
                background: COLORS.surfaceDim, border: `1px dashed ${COLORS.border}`, color: COLORS.textMuted, fontSize: 14, lineHeight: 1.6,
              }}>
                {isPerformance ? '모임이' : '출사가'} 시작되면 여기에 사진과 이야기가 모여요.
              </div>
            )}
          </div>
        ) : (
          <div role="tabpanel" id="gdp-panel-info" aria-labelledby="gdp-tab-info">
          {user && !isPerformance && (
            <OutingRoll
              gathering={gathering}
              joined={!!isCreator || myStatus === 'PARTICIPATING' || myStatus === 'WAITING'}
              waiting={myStatus === 'WAITING'}
              calendarEvent={calendarEvent}
              onJoin={() => setShowParticipateModal(true)}
              onGoFeed={goFeed}
            />
          )}
          <PlacePollCard gatheringId={gathering.id} canVote={!!user} />

          {/* 출사 준비 도구 — 빛 예보·색 사냥·AI 추천은 눌러야 펼친다(첫 화면이 2,000px 넘게 길어지던 것) */}
          {!isPerformance && (
            <section style={{ marginBottom: 20 }}>
              <button
                type="button"
                onClick={toggleTools}
                aria-expanded={toolsOpen}
                aria-controls="gathering-tools"
                style={{
                  width: '100%', minHeight: 56, padding: '0 18px', borderRadius: toolsOpen ? '16px 16px 0 0' : 16,
                  border: `1px solid ${COLORS.border}`, background: COLORS.surface, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, textAlign: 'left',
                }}
              >
                <span>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: COLORS.text }}>출사 준비 도구</span>
                  <span style={{ display: 'block', fontSize: 12, color: COLORS.textMuted, marginTop: 2 }}>
                    {[gathering.status !== 'ENDED' && '빛 예보', colorHuntOn && '색 사냥', 'AI 추천'].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={COLORS.textSecondary} strokeWidth="2" strokeLinecap="round" style={{ transform: toolsOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}><path d="M6 9l6 6 6-6" /></svg>
              </button>
              {toolsOpen && (
                <div id="gathering-tools" style={{ border: `1px solid ${COLORS.border}`, borderTop: 'none', borderRadius: '0 0 16px 16px', padding: '16px 12px 0', background: COLORS.bg }}>
                  {gathering.status !== 'ENDED' && <LightForecast gathering={gathering} />}
                  {colorHuntOn && <ColorHuntCard gathering={gathering} canEdit={!!(isCreator || user?.authority === 'WM' || user?.authority === 'SA')} />}
                  {/* SNAPDAY — AI 계절 추천(만든 사람·참가 신청자, 서버가 권한 검사) */}
                  <AiRecommendationCard gatheringId={gathering.id} canRequest={!!user} isCreator={!!isCreator} />
                </div>
              )}
            </section>
          )}

          {/* 소개글 */}
          {gathering.description && (
            <div style={{
              background: COLORS.surface, border: `1px solid ${COLORS.border}`,
              borderRadius: 16, padding: '20px', marginBottom: 20,
            }}>
              <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: COLORS.text }}>모임 소개</h2>
              <p style={{ margin: 0, fontSize: 14, color: COLORS.textSecondary, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                {gathering.description}
              </p>
            </div>
          )}

          {/* 상세 설명 */}
          {gathering.detailDescription && (
            <div style={{
              background: COLORS.surface, border: `1px solid ${COLORS.border}`,
              borderRadius: 16, padding: '20px', marginBottom: 20,
            }}>
              <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: COLORS.text }}>상세 내용</h2>
              <p style={{ margin: 0, fontSize: 14, color: COLORS.textSecondary, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                {gathering.detailDescription}
              </p>
            </div>
          )}

          {/* 준비 안내 */}
          {gathering.preparationNote && (
            <div style={{
              background: COLORS.primaryLight, border: `1px solid ${COLORS.primaryTonal || '#E5E5E5'}`,
              borderRadius: 16, padding: '16px 20px', marginBottom: 20,
            }}>
              <h2 style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 700, color: COLORS.primary }}>준비 안내</h2>
              <p style={{ margin: 0, fontSize: 13, color: COLORS.primary, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                {gathering.preparationNote}
              </p>
            </div>
          )}

          {/* ── 모집마감 / 예정됨 ────────────────────────── */}
          {isClosed && (
            <div style={{
              padding: '16px 20px', borderRadius: 12, marginBottom: 20,
              background: COLORS.surfaceDim, border: `1px solid ${COLORS.border}`,
              color: COLORS.textMuted, fontSize: 14, textAlign: 'center',
            }}>
              모집이 마감되었습니다
            </div>
          )}
          {/* 해시태그 */}
          {gathering.hashtags && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
              {gathering.hashtags.split(/[\s,]+/).map(t => t.replace(/^#+/, '')).filter(Boolean).map((tag, i) => (   // 서버는 콤마 구분으로도 저장한다
                <span key={i} style={{
                  padding: '4px 10px', borderRadius: 99,
                  background: COLORS.surfaceDim, border: `1px solid ${COLORS.border}`,
                  fontSize: 12, color: COLORS.textSecondary,
                }}>
                  #{tag}
                </span>
              ))}
            </div>
          )}
          </div>
        )}

      </div>

      {/* 모달들 */}
      {showParticipateModal && (
        <ParticipateConfirmModal
          participantCount={gathering.participantCount}
          maxParticipants={gathering.maxParticipants}
          onConfirm={handleParticipate}
          onClose={() => setShowParticipateModal(false)}
          loading={actionLoading}
        />
      )}
      {showNotParticipateModal && (
        <NotParticipatingModal
          participantCount={gathering.participantCount}
          maxParticipants={gathering.maxParticipants}
          onConfirm={handleNotParticipate}
          onClose={() => setShowNotParticipateModal(false)}
          loading={actionLoading}
        />
      )}
    </div>
  );
}

function InfoRow({ icon, label, children }: { icon?: any; label?: any; children?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 14, color: COLORS.textSecondary }}>
      <span style={{ fontSize: 15, flexShrink: 0 }}>{icon}</span>
      <span style={{ color: COLORS.textMuted, minWidth: 64, flexShrink: 0 }}>{label}</span>
      <span style={{ color: COLORS.text, flex: 1 }}>{children}</span>
    </div>
  );
}

function ParticipateButton({ onClick }: { onClick?: (...args: any[]) => any }) {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        flex: 1, padding: '12px',
        background: hovered ? COLORS.primaryDark : COLORS.primary,
        border: 'none', borderRadius: 12, cursor: 'pointer',
        fontSize: 15, fontWeight: 700, color: '#fff',
        transition: 'all 0.15s', boxShadow: hovered ? '0 4px 14px rgba(17,17,17,0.28)' : 'none',
      }}
    >
      ✓ 참여하기
    </button>
  );
}

function NotParticipateButton({ onClick }: { onClick?: (...args: any[]) => any }) {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        flex: 1, padding: '12px',
        background: hovered ? COLORS.surfaceDim : COLORS.surface,
        border: `1px solid ${hovered ? COLORS.textHint : COLORS.border}`,
        borderRadius: 12, cursor: 'pointer',
        fontSize: 15, fontWeight: 600, color: COLORS.textSecondary,
        transition: 'all 0.15s',
      }}
    >
      ✗ 미참여
    </button>
  );
}
