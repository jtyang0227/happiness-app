import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { inquiryApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { COLORS } from '../constants/colors';
import DotEmptyState from '../components/common/DotEmptyState';
import WorkspaceTabs from '../components/workspace/WorkspaceTabs';
import { bookingApi } from '../services/bookingApi';
import { BOOKING_CODE_BY_SHOOT_TYPE } from '../constants/shootTypes';
import { confirmDialog } from '../utils/confirm';
import { toast } from '../utils/toast';
import { SkeletonListRows } from '../components/common/Skeleton';
import { apiErrorMessage } from '../utils/errorMessage';
import ReplyDraftSheet from '../components/reply/ReplyDraftSheet';

/* 답장 여부는 서버에 칸이 없어 이 기기에만 기억한다(문의 id 목록). 예약 여부는 같은 이메일의 예약이 있는지로 판단. */
const repliedKey = (memberId) => `inquiry_replied_${memberId}`;
function loadReplied(memberId): Set<number> {
  try { return new Set(JSON.parse(localStorage.getItem(repliedKey(memberId)) || '[]')); } catch { return new Set(); }
}
function saveReplied(memberId, set: Set<number>) {
  try { localStorage.setItem(repliedKey(memberId), JSON.stringify([...set])); } catch { /* 저장 공간 없음 — 화면 상태만 */ }
}

/** 핀의 초안을 못 불러왔을 때 쓰는 기본 답장. 예약 링크를 넣어 손님이 바로 날짜를 고를 수 있게 */
function basicReply(inquiry, user) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://happiness.io.kr';
  const code = BOOKING_CODE_BY_SHOOT_TYPE[inquiry.shootType];
  const link = user?.profileName ? `${origin}/booking/${user.profileName}${code ? `?shootType=${code}` : ''}` : '';
  const body = [
    `안녕하세요 ${inquiry.senderName}님, ${user?.name || ''}입니다.`,
    '문의 주셔서 감사해요.',
    '',
    link ? `아래 링크에서 원하시는 날짜와 시간을 바로 고르실 수 있어요.\n${link}` : '',
    '',
    '---',
    `보내 주신 문의: ${inquiry.message}`,
  ].join('\n');
  return { to: inquiry.senderEmail, subject: `[촬영 문의 답장] ${user?.name || ''}`, body };
}

const STATUS_META = {
  new:     { label: '새 문의', bg: COLORS.text, color: '#fff' },
  todo:    { label: '답장 전', bg: COLORS.fill, color: COLORS.text },
  replied: { label: '답장함',  bg: COLORS.fill, color: COLORS.textSecondary },
  booked:  { label: '예약됨',  bg: COLORS.successTonal, color: COLORS.successText },
};
const statusOf = (inquiry, replied: Set<number>, bookedEmails: Set<string>) =>
  bookedEmails.has((inquiry.senderEmail || '').toLowerCase()) ? 'booked'
    : replied.has(inquiry.id) ? 'replied'
    : !inquiry.isRead ? 'new' : 'todo';

const SHOOT_TYPE_LABELS = {
  '결혼식': '결혼식', '제품촬영': '제품', '인물/프로필': '인물',
  '풍경': '풍경', '행사/이벤트': '행사', '가족': '👨‍👩‍👧 가족', '기타': '기타',
};

function InquiryCard({ inquiry, onRead, onDelete, profileName, status, onReplied, onReply, onCopyLink }: { inquiry?: any; onRead?: (...args: any[]) => any; onDelete?: (...args: any[]) => any; profileName?: any; status?: string; onReplied?: (id: number, on: boolean) => void; onReply?: (inquiry: any) => void; onCopyLink?: (...args: any[]) => any }) {
  const [expanded, setExpanded] = useState(false);

  const handleExpand = () => {
    setExpanded(p => !p);
    if (!inquiry.isRead) onRead(inquiry.id);
  };

  return (
    <div style={{
      background: COLORS.surface, borderRadius: 14,
      border: `1.5px solid ${inquiry.isRead ? COLORS.border : COLORS.primary}`,
      boxShadow: inquiry.isRead ? 'none' : '0 2px 12px rgba(17,17,17,0.12)',
      marginBottom: 12, overflow: 'hidden', transition: 'border-color 0.2s',
    }}>
      {/* 헤더 */}
      <div
        onClick={handleExpand}
        style={{
          padding: '16px 20px', cursor: 'pointer', display: 'flex',
          alignItems: 'center', gap: 12, userSelect: 'none',
        }}
      >
        {!inquiry.isRead && (
          <div style={{
            width: 8, height: 8, borderRadius: '50%',
            background: COLORS.primary, flexShrink: 0,
          }} />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, fontWeight: inquiry.isRead ? 600 : 800, color: COLORS.text }}>
              {inquiry.senderName}
            </span>
            {status && status !== 'new' && (
              <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 8, background: STATUS_META[status].bg, color: STATUS_META[status].color }}>
                {STATUS_META[status].label}
              </span>
            )}
            <span style={{ fontSize: 12, color: COLORS.textMuted }}>{inquiry.senderEmail}</span>
            {inquiry.shootType && (
              <span style={{
                fontSize: 11, fontWeight: 700,
                padding: '2px 8px', borderRadius: 8,
                background: COLORS.primaryLight, color: COLORS.primary,
              }}>
                {SHOOT_TYPE_LABELS[inquiry.shootType] || inquiry.shootType}
              </span>
            )}
            {inquiry.sourceSeriesId && (
              <span title="작업 노트 페이지에서 온 문의" style={{
                fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 8,
                background: COLORS.fill, color: COLORS.textSecondary,
              }}>
                작업 보고 문의
              </span>
            )}
          </div>
          <div style={{
            fontSize: 13, color: COLORS.textSecondary,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>
            {inquiry.message}
          </div>
        </div>
        <div style={{ fontSize: 11, color: COLORS.textMuted, flexShrink: 0 }}>
          {inquiry.createdAt ? new Date(inquiry.createdAt).toLocaleDateString('ko-KR') : ''}
        </div>
        <span style={{ color: COLORS.textMuted, fontSize: 14 }}>{expanded ? '▲' : '▼'}</span>
      </div>

      {/* 본문 */}
      {expanded && (
        <div style={{
          padding: '0 20px 20px', borderTop: `1px solid ${COLORS.border}`, paddingTop: 16,
        }}>
          {/* 출처 작업 — 작업 노트 페이지의 "이런 촬영 문의하기"로 들어온 문의 */}
          {inquiry.sourceSeriesId && (
            <div style={{ fontSize: 12, color: COLORS.textSecondary, marginBottom: 12 }}>
              {inquiry.sourceSeriesTitle
                ? <>
                    {profileName
                      ? <Link to={`/portfolio/${profileName}/work/${inquiry.sourceSeriesId}`} style={{ color: COLORS.primary, fontWeight: 700, textDecoration: 'none' }}>'{inquiry.sourceSeriesTitle}'</Link>
                      : <strong>'{inquiry.sourceSeriesTitle}'</strong>} 작업을 보고 보낸 문의예요
                  </>
                : '작업 노트에서 보낸 문의예요 (해당 작업은 삭제됨)'}
            </div>
          )}
          {(inquiry.shootDate || inquiry.budget) && (
            <div style={{ display: 'flex', gap: 24, marginBottom: 12 }}>
              {inquiry.shootDate && (
                <div>
                  <span style={{ fontSize: 11, color: COLORS.textMuted, fontWeight: 600 }}>희망 날짜</span>
                  <p style={{ fontSize: 13, color: COLORS.text, marginTop: 2 }}>{inquiry.shootDate}</p>
                </div>
              )}
              {inquiry.budget && (
                <div>
                  <span style={{ fontSize: 11, color: COLORS.textMuted, fontWeight: 600 }}>예산</span>
                  <p style={{ fontSize: 13, color: COLORS.text, marginTop: 2 }}>{inquiry.budget}</p>
                </div>
              )}
            </div>
          )}
          <div style={{
            background: COLORS.fill, borderRadius: 10, padding: '14px 16px',
            fontSize: 14, color: COLORS.text, lineHeight: 1.7, whiteSpace: 'pre-wrap',
            marginBottom: 14,
          }}>
            {inquiry.message}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => onReply(inquiry)}
              style={{
                flex: '1 1 140px', minHeight: 44, borderRadius: 22, fontSize: 14, fontWeight: 700,
                border: 'none', background: COLORS.primary, color: '#fff', cursor: 'pointer',
              }}
            >
              답장 준비
            </button>
            {profileName && (
              <button
                type="button"
                onClick={() => onCopyLink(inquiry)}
                style={{
                  flex: '1 1 140px', minHeight: 44, borderRadius: 22, fontSize: 14, fontWeight: 600,
                  border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text, cursor: 'pointer',
                }}
              >
                예약 링크 복사
              </button>
            )}
          </div>
          <p style={{ margin: '8px 2px 0', fontSize: 12, color: COLORS.textMuted, lineHeight: 1.5 }}>
            핀이 일정과 가격표를 보고 답장 초안을 써 둬요. 보내기 전에 고칠 수 있어요.
          </p>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 12 }}>
            {status !== 'booked' && (
              <button
                type="button"
                onClick={() => onReplied(inquiry.id, status !== 'replied')}
                aria-pressed={status === 'replied'}
                style={{ minHeight: 40, padding: '0 14px', borderRadius: 12, border: 'none', background: COLORS.fill, color: COLORS.textSecondary, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                {status === 'replied' ? '답장 안 함으로 되돌리기' : '답장했어요로 표시'}
              </button>
            )}
            <button
              onClick={() => onDelete(inquiry.id)}
              style={{
                marginLeft: 'auto', minHeight: 40, padding: '0 14px', borderRadius: 12, fontSize: 13, fontWeight: 600,
                border: 'none', background: 'none', color: COLORS.dangerText, cursor: 'pointer',
              }}
            >
              삭제
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function InquiryInboxPage() {
  const { user } = useAuth();
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'todo' | 'replied' | 'booked'
  const [replied, setReplied] = useState<Set<number>>(new Set());
  const [bookedEmails, setBookedEmails] = useState<Set<string>>(new Set());
  const [replying, setReplying] = useState<any>(null);

  useEffect(() => {
    if (!user?.id) return;
    setReplied(loadReplied(user.id));
    // 예약됨 판정 — 같은 이메일로 들어온 예약(취소·거절 제외). 못 불러와도 문의함은 그대로
    bookingApi.getMyBookings()
      .then(list => setBookedEmails(new Set((Array.isArray(list) ? list : [])
        .filter(b => b.clientEmail && b.status !== 'CANCELLED' && b.status !== 'REJECTED')
        .map(b => b.clientEmail.toLowerCase()))))
      .catch(() => {});
  }, [user?.id]);

  const handleReplied = (id: number, on: boolean) => {
    setReplied(prev => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      saveReplied(user?.id, next);
      return next;
    });
  };

  const handleCopyLink = async (inquiry) => {
    const code = BOOKING_CODE_BY_SHOOT_TYPE[inquiry.shootType];
    const link = `${window.location.origin}/booking/${user.profileName}${code ? `?shootType=${code}` : ''}`;
    try {
      await navigator.clipboard.writeText(link);
      toast('예약 링크를 복사했어요');
    } catch {
      window.prompt('예약 링크', link);
    }
  };

  const fetchInbox = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const data = await inquiryApi.getInbox(user.id);
      setInquiries(Array.isArray(data) ? data : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { fetchInbox(); }, [fetchInbox]);

  const handleRead = async (id) => {
    try {
      await inquiryApi.markRead(id);
      setInquiries(prev => prev.map(i => i.id === id ? { ...i, isRead: true } : i));
    } catch {}
  };

  const handleDelete = async (id) => {
    if (!(await confirmDialog({ title: '이 문의를 삭제할까요?', message: '삭제하면 되돌릴 수 없어요.', confirmLabel: '삭제', danger: true }))) return;
    try {
      await inquiryApi.remove(id);
      setInquiries(prev => prev.filter(i => i.id !== id));
    } catch (e) {
      toast(apiErrorMessage(e, '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'), { kind: 'error' });
    }
  };

  const withStatus = inquiries.map(i => ({ ...i, _status: statusOf(i, replied, bookedEmails) }));
  const countOf = (k) => withStatus.filter(i => (k === 'todo' ? i._status === 'new' || i._status === 'todo' : i._status === k)).length;
  const filtered = filter === 'all' ? withStatus
    : withStatus.filter(i => (filter === 'todo' ? i._status === 'new' || i._status === 'todo' : i._status === filter));
  const unreadCount = inquiries.filter(i => !i.isRead).length;

  return (
    <>
    <WorkspaceTabs />
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '24px 20px 60px' }}>
      {/* 헤더 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: COLORS.text, marginBottom: 4 }}>
            문의 수신함
          </h1>
          <p style={{ color: COLORS.textSecondary, fontSize: 14 }}>
            총 {inquiries.length}건 {unreadCount > 0 && (
              <span style={{ color: COLORS.primary, fontWeight: 700 }}>/ 읽지 않음 {unreadCount}건</span>
            )}
          </p>
        </div>
      </div>

      {/* 필터 탭 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, overflowX: 'auto' }}>
        {[
          { key: 'all', label: `전체 ${inquiries.length}` },
          { key: 'todo', label: `답장 전 ${countOf('todo')}` },
          { key: 'replied', label: `답장함 ${countOf('replied')}` },
          { key: 'booked', label: `예약됨 ${countOf('booked')}` },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            aria-pressed={filter === tab.key}
            style={{
              minHeight: 36, padding: '0 14px', borderRadius: 20, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
              border: 'none', cursor: 'pointer',
              background: filter === tab.key ? COLORS.primary : COLORS.border,
              color: filter === tab.key ? '#fff' : COLORS.textSecondary,
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 목록 */}
      {loading ? (
        <SkeletonListRows count={4} />
      ) : filtered.length === 0 ? (
        <DotEmptyState
          theme="light"
          icon="✉"
          title={filter === 'all' ? '받은 문의가 없습니다' : `${{ todo: '답장 전', replied: '답장한', booked: '예약된' }[filter]} 문의가 없어요`}
          description={filter === 'all' ? '포트폴리오를 공유해 첫 문의를 받아보세요' : undefined}
        />
      ) : (
        filtered.map(inquiry => (
          <InquiryCard
            key={inquiry.id}
            inquiry={inquiry}
            onRead={handleRead}
            onDelete={handleDelete}
            profileName={user?.profileName}
            status={inquiry._status}
            onReplied={handleReplied}
            onReply={setReplying}
            onCopyLink={handleCopyLink}
          />
        ))
      )}
    </div>
    {replying && (
      <ReplyDraftSheet
        key={replying.id}
        name={replying.senderName}
        load={() => inquiryApi.getReplyDraft(replying.id)}
        fallback={basicReply(replying, user)}
        onSent={() => handleReplied(replying.id, true)}
        onClose={() => setReplying(null)}
      />
    )}
    </>
  );
}
