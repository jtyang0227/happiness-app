import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '../../components/layout/AdminLayout';
import { apiCall } from '../../api/typedApi';
import type { AdminComment } from '@happiness/api-contract';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { COLORS } from '../../constants/colors';
import { apiErrorMessage } from '../../utils/errorMessage';
import { fmt, input, PageHead, Pager, SmallButton, StateRow, tableWrap, td, th } from '../../components/admin/adminUi';

const PAGE_SIZE = 20;

/** 앱 /admin/comments — 사진 댓글 검색·삭제(답글 함께, 걸린 신고는 처리 완료) */
export default function AdminCommentsPage() {
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ content: AdminComment[]; total: number }>({ content: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError('');
    apiCall('GET /admin/comments', { query: { q: applied || undefined, page, size: PAGE_SIZE } })
      .then(r => setData(r.data ?? { content: [], total: 0 }))
      .catch(err => { setData({ content: [], total: 0 }); setError(apiErrorMessage(err, '댓글을 불러오지 못했어요.')); })
      .finally(() => setLoading(false));
  }, [applied, page, reload]);

  const remove = async (c: AdminComment) => {
    const ok = await confirmDialog({
      title: '이 댓글을 지울까요?',
      message: `${c.memberName}: "${c.content.slice(0, 60)}"${c.replyCount > 0 ? `\n답글 ${c.replyCount}개도 함께 지워져요.` : ''}\n지우면 되돌릴 수 없어요.`,
      confirmLabel: '삭제', danger: true,
    });
    if (!ok) return;
    try {
      const r = await apiCall('DELETE /admin/comments/{id}', { params: { id: c.id } });
      toast(`댓글 ${r.data?.deleted ?? 1}개를 지웠어요.`, { kind: 'success' });
      setReload(n => n + 1);
    } catch (err) {
      toast(apiErrorMessage(err, '댓글을 지우지 못했어요.'), { kind: 'error' });
    }
  };

  return (
    <AdminLayout currentPageTitle="댓글 관리">
      <div style={{ maxWidth: 1100 }}>
        <PageHead title="댓글 관리" desc="사진에 달린 댓글을 찾아보고 지웁니다. 지운 댓글에 걸린 신고는 처리 완료로 바뀌어요." />
        <form
          onSubmit={(e) => { e.preventDefault(); setPage(0); setApplied(q.trim()); }}
          style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}
        >
          <input
            aria-label="댓글 검색" placeholder="내용이나 작성자 이름" value={q} onChange={e => setQ(e.target.value)}
            style={{ ...input, flex: '1 1 240px', maxWidth: 360 }}
          />
          <SmallButton type="submit">검색</SmallButton>
          <span style={{ fontSize: 12, color: COLORS.textMuted, alignSelf: 'center' }}>{data.total.toLocaleString()}개</span>
        </form>
        {error && <div role="alert" style={{ color: COLORS.dangerText, fontSize: 13, marginBottom: 10 }}>{error}</div>}
        <div style={tableWrap}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${COLORS.border}`, background: COLORS.surfaceDim }}>
                <th style={th}>작성자</th><th style={th}>내용</th><th style={th}>사진</th><th style={th}>작성</th><th style={th} />
              </tr>
            </thead>
            <tbody>
              {loading ? <StateRow colSpan={5}>불러오는 중…</StateRow>
                : data.content.length === 0 ? <StateRow colSpan={5}>{applied ? '찾는 댓글이 없어요.' : '댓글이 없어요.'}</StateRow>
                : data.content.map(c => (
                  <tr key={c.id} style={{ borderBottom: `1px solid ${COLORS.fill}` }}>
                    <td style={td}><Link to={`/admin/members/${c.memberId}`} style={{ color: COLORS.text, fontWeight: 600 }}>{c.memberName}</Link></td>
                    <td style={{ ...td, color: COLORS.text, maxWidth: 420, whiteSpace: 'pre-line', wordBreak: 'break-word' }}>
                      {c.parentId && <span style={{ color: COLORS.textMuted }}>↳ 답글 · </span>}
                      {c.content}
                      {c.replyCount > 0 && <span style={{ color: COLORS.textMuted }}> (답글 {c.replyCount})</span>}
                    </td>
                    <td style={td}>
                      <a href={`/photo/${c.photoId}`} target="_blank" rel="noreferrer" style={{ color: COLORS.textSecondary }}>
                        {c.photoTitle || `사진 ${c.photoId}`}
                      </a>
                    </td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(c.createdAt)}</td>
                    <td style={td}><SmallButton danger onClick={() => remove(c)}>삭제</SmallButton></td>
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
