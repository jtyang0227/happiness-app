import React, { useEffect, useState } from 'react';
import AdminLayout from '../../components/layout/AdminLayout';
import { apiCall } from '../../api/typedApi';
import type { AdminOpsBooking, AdminOpsGathering, AdminOpsInquiry, AdminOpsPage as OpsPage, AdminOpsStats } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import { apiErrorMessage } from '../../utils/errorMessage';

type OpsRow = AdminOpsInquiry | AdminOpsBooking | AdminOpsGathering;

/** 탭마다 경로가 다르다 — 키를 글자 그대로 써야 타입이 맞는다 */
function loadOps(tab: string, query: { page: number; size: number; status?: string }): Promise<OpsPage<OpsRow>> {
  if (tab === 'bookings') return apiCall('GET /admin/ops/bookings', { query }).then(r => r.data);
  if (tab === 'gatherings') return apiCall('GET /admin/ops/gatherings', { query }).then(r => r.data);
  return apiCall('GET /admin/ops/inquiries', { query: { page: query.page, size: query.size } }).then(r => r.data);
}

/** 앱 /admin — 운영 현황 숫자 + 문의·예약·모임 목록(읽기 전용, 고객 연락처는 서버가 가림) */
const TABS = [
  { key: 'inquiries', label: '문의' },
  { key: 'bookings', label: '예약' },
  { key: 'gatherings', label: '모임' },
];

const BOOKING_STATUS = { REQUESTED: '요청', CONFIRMED: '확정', REJECTED: '거절', CANCELLED: '취소' };
const GATHERING_STATUS = { RECRUITING: '모집 중', RECRUITMENT_CLOSED: '모집 마감', SCHEDULED: '예정', ONGOING: '진행 중', ENDED: '종료' };
const PAGE_SIZE = 20;

const card = { background: '#fff', borderRadius: 12, border: `1px solid ${COLORS.border}`, padding: '14px 16px' };
const th = { padding: '10px 14px', textAlign: 'left' as const, fontSize: 11, fontWeight: 700, color: COLORS.textMuted, whiteSpace: 'nowrap' as const };
const td = { padding: '11px 14px', fontSize: 12, color: COLORS.textSecondary, verticalAlign: 'top' as const };

function fmt(dt) {
  if (!dt) return '-';
  return String(dt).replace('T', ' ').slice(0, 16);
}

export default function AdminOpsPage() {
  const [stats, setStats] = useState<AdminOpsStats | null>(null);
  const [tab, setTab] = useState('inquiries');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ content: any[]; total: number }>({ content: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiCall('GET /admin/ops/stats').then(r => setStats(r.data)).catch(() => setStats(null));
  }, []);

  useEffect(() => {
    setLoading(true);
    setError('');
    const query: { page: number; size: number; status?: string } = { page, size: PAGE_SIZE };
    if (status && tab !== 'inquiries') query.status = status;
    loadOps(tab, query)
      .then(d => setData(d ?? { content: [], total: 0 }))
      .catch(err => { setData({ content: [], total: 0 }); setError(apiErrorMessage(err, '목록을 불러오지 못했어요.')); })
      .finally(() => setLoading(false));
  }, [tab, status, page]);

  const changeTab = (k) => { setTab(k); setStatus(''); setPage(0); };
  const lastPage = Math.max(0, Math.ceil((data.total || 0) / PAGE_SIZE) - 1);
  const statusOptions = tab === 'bookings' ? BOOKING_STATUS : tab === 'gatherings' ? GATHERING_STATUS : null;

  const STAT_ITEMS = stats ? [
    { label: '회원', value: stats.members, sub: `최근 7일 +${stats.newMembers} · 정지 ${stats.suspended}` },
    { label: '사진', value: stats.photos, sub: `최근 7일 +${stats.newPhotos}` },
    { label: '문의', value: stats.inquiries, sub: `안 읽음 ${stats.unreadInquiries}` },
    { label: '예약', value: stats.bookings, sub: `요청 대기 ${stats.requestedBookings}` },
    { label: '모임', value: stats.gatherings, sub: `모집 중 ${stats.recruiting}` },
    { label: '신고', value: stats.pendingReports, sub: '처리 대기' },
  ] : [];

  return (
    <AdminLayout currentPageTitle="문의·예약·모임">
      <div style={{ maxWidth: 1100 }}>
        <div style={{ marginBottom: 20 }}>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: COLORS.text, marginBottom: 4 }}>문의·예약·모임</h1>
          <p style={{ fontSize: 13, color: COLORS.textMuted }}>전체 작가의 문의·예약과 모임을 봅니다. 고객 연락처는 일부를 가려서 보여요.</p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10, marginBottom: 24 }}>
          {stats == null
            ? Array.from({ length: 6 }).map((_, i) => <div key={i} style={{ ...card, height: 74, background: '#F5F5F5', border: 'none' }} />)
            : STAT_ITEMS.map(s => (
              <div key={s.label} style={card}>
                <div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 4 }}>{s.label}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: COLORS.text }}>{Number(s.value).toLocaleString('ko-KR')}</div>
                <div style={{ fontSize: 11, color: COLORS.textMuted, marginTop: 2 }}>{s.sub}</div>
              </div>
            ))}
        </div>

        <div role="tablist" style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          {TABS.map(t => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => changeTab(t.key)} style={{
              padding: '7px 14px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer',
              border: '1px solid ' + (tab === t.key ? '#111111' : COLORS.border),
              background: tab === t.key ? '#111111' : '#fff', color: tab === t.key ? '#fff' : COLORS.textSecondary,
            }}>{t.label}</button>
          ))}
          {statusOptions && (
            <select aria-label="상태" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }} style={{
              marginLeft: 'auto', padding: '7px 10px', borderRadius: 8, border: `1px solid ${COLORS.border}`, fontSize: 13, background: '#fff',
            }}>
              <option value="">전체 상태</option>
              {Object.entries(statusOptions).map(([k, v]) => <option key={k} value={k}>{v as string}</option>)}
            </select>
          )}
        </div>

        <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${COLORS.border}`, overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: '40px 0', textAlign: 'center', color: COLORS.textMuted }}>불러오는 중...</div>
          ) : error ? (
            <div role="alert" style={{ padding: '40px 0', textAlign: 'center', color: '#e53e3e' }}>{error}</div>
          ) : data.content.length === 0 ? (
            <div style={{ padding: '40px 0', textAlign: 'center', color: COLORS.textMuted }}>아직 없어요</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${COLORS.border}`, background: COLORS.surfaceDim }}>
                  {(tab === 'inquiries'
                    ? ['받은 작가', '보낸 사람', '촬영', '메시지', '읽음', '받은 시각']
                    : tab === 'bookings'
                      ? ['작가', '고객', '연락처', '촬영일', '유형', '상태', '요청 시각']
                      : ['제목', '종류', '장소', '시작', '인원', '상태', '만든 사람']
                  ).map(h => <th key={h} style={th}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.content.map((r, i) => (
                  <tr key={r.id} style={{ borderBottom: i < data.content.length - 1 ? `1px solid ${COLORS.fill}` : 'none' }}>
                    {tab === 'inquiries' && (<>
                      <td style={td}>{r.receiverName ?? `#${r.receiverMemberId}`}</td>
                      <td style={td}>{r.senderName}<div style={{ color: COLORS.textMuted }}>{r.senderEmail}</div></td>
                      <td style={td}>{[r.shootType, r.shootDate, r.budget].filter(Boolean).join(' · ') || '-'}</td>
                      <td style={{ ...td, maxWidth: 320, whiteSpace: 'pre-line' }}>{r.message?.length > 140 ? r.message.slice(0, 140) + '…' : r.message}</td>
                      <td style={td}>{r.isRead ? '읽음' : <b>안 읽음</b>}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(r.createdAt)}</td>
                    </>)}
                    {tab === 'bookings' && (<>
                      <td style={td}>{r.photographerName ?? `#${r.memberId}`}</td>
                      <td style={td}>{r.clientName}</td>
                      <td style={td}>{[r.clientPhone, r.clientEmail].filter(Boolean).join(' · ') || '-'}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.shootDate}{r.shootTime ? ` ${r.shootTime}` : ''}</td>
                      <td style={td}>{r.shootType || '-'}</td>
                      <td style={td}>{BOOKING_STATUS[r.status] ?? r.status ?? '-'}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(r.createdAt)}</td>
                    </>)}
                    {tab === 'gatherings' && (<>
                      <td style={td}><a href={`/gatherings/${r.id}`} style={{ color: '#111111', fontWeight: 600 }}>{r.title}</a></td>
                      <td style={td}>{r.category === 'PERFORMANCE' ? '공연·전시' : '출사'}</td>
                      <td style={td}>{r.location}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(r.startDateTime)}</td>
                      <td style={td}>{r.participantCount}/{r.maxParticipants}</td>
                      <td style={td}>{GATHERING_STATUS[r.status] ?? r.status}</td>
                      <td style={td}>{r.creatorName ?? `#${r.createdBy}`}</td>
                    </>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {data.total > PAGE_SIZE && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: 14, fontSize: 13, color: COLORS.textSecondary }}>
            <button disabled={page === 0} onClick={() => setPage(p => p - 1)} style={pagerBtn(page === 0)}>이전</button>
            <span>{page + 1} / {lastPage + 1}</span>
            <button disabled={page >= lastPage} onClick={() => setPage(p => p + 1)} style={pagerBtn(page >= lastPage)}>다음</button>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

function pagerBtn(disabled) {
  return {
    padding: '6px 12px', borderRadius: 8, border: `1px solid ${COLORS.border}`, background: '#fff',
    color: disabled ? COLORS.textHint : COLORS.text, cursor: disabled ? 'default' : 'pointer', fontSize: 13,
  };
}
