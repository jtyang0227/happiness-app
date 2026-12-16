import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AdminLayout from '../../components/layout/AdminLayout';
import SegmentedControl from '../../components/common/SegmentedControl';
import { apiCall } from '../../api/typedApi';
import type { AdminAuditLog, AuditActionType } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import { apiErrorMessage } from '../../utils/errorMessage';
import { fmt, PageHead, Pager, SmallButton, StateRow, tableWrap, td, th } from '../../components/admin/adminUi';

const PAGE_SIZE = 30;
type Filter = 'ALL' | AuditActionType;
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'ALL', label: '전체' }, { value: 'ADMIN_API', label: '관리자 작업' },
  { value: 'LOGIN_SUCCESS', label: '로그인' }, { value: 'LOGIN_FAILURE', label: '로그인 실패' },
];
const TYPE_LABEL: Record<string, string> = { ADMIN_API: '관리자 작업', LOGIN_SUCCESS: '로그인', LOGIN_FAILURE: '로그인 실패' };

/**
 * 앱 /admin/audit — 접속 기록(security_audit_log). 관리자가 어떤 화면·회원 정보를 봤는지, 로그인·실패.
 * ?target=회원 → 그 회원 정보를 본 관리자 기록, ?memberId=회원 → 그 회원이 한 일. 접속 주소는 뒤를 가린다.
 */
export default function AdminAuditPage() {
  const [params, setParams] = useSearchParams();
  const target = params.get('target');
  const memberId = params.get('memberId');
  const [filter, setFilter] = useState<Filter>(target ? 'ADMIN_API' : 'ALL');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ content: AdminAuditLog[]; total: number }>({ content: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiCall('GET /admin/audit', {
      query: {
        type: filter === 'ALL' ? undefined : filter,
        target: target ? Number(target) : undefined,
        memberId: memberId ? Number(memberId) : undefined,
        page, size: PAGE_SIZE,
      },
    })
      .then(r => setData(r.data ?? { content: [], total: 0 }))
      .catch(err => { setData({ content: [], total: 0 }); setError(apiErrorMessage(err, '기록을 불러오지 못했어요.')); })
      .finally(() => setLoading(false));
  }, [filter, page, target, memberId]);

  const scope = target ? `회원 ${target}번 정보를 본 기록` : memberId ? `회원 ${memberId}번의 기록` : null;

  return (
    <AdminLayout currentPageTitle="접속 기록">
      <div style={{ maxWidth: 1100 }}>
        <PageHead title="접속 기록" desc="관리자가 본 화면·회원 정보와 로그인 기록입니다. 개인정보 열람 확인용으로 남겨요." />
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
          <SegmentedControl ariaLabel="기록 종류" size="sm" value={filter} options={FILTERS}
            onChange={(v) => { setFilter(v); setPage(0); }} style={{ width: 380, maxWidth: '100%' }} />
          {scope && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: COLORS.text, background: COLORS.fill, padding: '5px 10px', borderRadius: 8 }}>
              {scope}
              <SmallButton onClick={() => { setParams({}); setPage(0); }}>✕ 풀기</SmallButton>
            </span>
          )}
          <span style={{ fontSize: 12, color: COLORS.textMuted }}>{data.total.toLocaleString()}건</span>
        </div>
        {error && <div role="alert" style={{ color: COLORS.dangerText, fontSize: 13, marginBottom: 10 }}>{error}</div>}
        <div style={tableWrap}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
            <thead>
              <tr style={{ background: COLORS.surfaceDim, borderBottom: `1px solid ${COLORS.border}` }}>
                <th style={th}>시각</th><th style={th}>누가</th><th style={th}>종류</th><th style={th}>내용</th><th style={th}>접속 주소</th>
              </tr>
            </thead>
            <tbody>
              {loading ? <StateRow colSpan={5}>불러오는 중…</StateRow>
                : data.content.length === 0 ? <StateRow colSpan={5}>기록이 없어요.</StateRow>
                : data.content.map(r => (
                  <tr key={r.id} style={{ borderBottom: `1px solid ${COLORS.fill}` }}>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(r.createdAt)}</td>
                    <td style={td}>
                      {r.memberId
                        ? <Link to={`/admin/members/${r.memberId}`} style={{ color: COLORS.text, fontWeight: 600 }}>{r.memberName ?? `회원 ${r.memberId}`}</Link>
                        : <span style={{ color: COLORS.textMuted }}>알 수 없음</span>}
                    </td>
                    <td style={{ ...td, whiteSpace: 'nowrap', color: r.success ? COLORS.textSecondary : COLORS.dangerText, fontWeight: r.success ? 400 : 700 }}>
                      {TYPE_LABEL[r.actionType] ?? r.actionType}
                    </td>
                    <td style={{ ...td, wordBreak: 'break-all' }}>
                      {r.targetMemberId && (
                        <div style={{ color: COLORS.text, fontWeight: 600 }}>
                          회원 <Link to={`/admin/members/${r.targetMemberId}`} style={{ color: COLORS.text }}>{r.targetMemberName ?? r.targetMemberId}</Link> 정보
                        </div>
                      )}
                      <code style={{ fontSize: 11, color: COLORS.textMuted }}>{r.actionDetail}</code>
                    </td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.ipAddress ?? '-'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <Pager page={page} total={data.total} size={PAGE_SIZE} onChange={setPage} />
      </div>
    </AdminLayout>
  );
}
