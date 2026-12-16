import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '../../components/layout/AdminLayout';
import { apiCall } from '../../api/typedApi';
import type { AdminPersonTag } from '@happiness/api-contract';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { COLORS } from '../../constants/colors';
import { apiErrorMessage } from '../../utils/errorMessage';
import { card, fmt, input, PageHead, SmallButton, StateRow, tableWrap, td, th } from '../../components/admin/adminUi';

/**
 * 앱 /admin/tags — 사진에 붙은 "사람 태그"(이 사진에 나온 회원)를 태그된 회원별로 본다.
 * 예전 화면은 키워드 태그 예시 데이터였지만, 이 앱의 태그는 사람 태그다(photo_tags).
 * 지우기 = 그 회원을 가리키는 태그 전부(탈퇴한 회원·잘못 붙은 태그 정리용).
 */
export default function AdminTagsPage() {
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const [tags, setTags] = useState<AdminPersonTag[]>([]);
  const [totalTags, setTotalTags] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError('');
    apiCall('GET /admin/tags', { query: { q: applied || undefined } })
      .then(r => { setTags(r.data?.tags ?? []); setTotalTags(r.data?.totalTags ?? 0); })
      .catch(err => { setTags([]); setError(apiErrorMessage(err, '태그를 불러오지 못했어요.')); })
      .finally(() => setLoading(false));
  }, [applied, reload]);

  const remove = async (t: AdminPersonTag) => {
    const ok = await confirmDialog({
      title: `"${t.name}" 태그를 모두 지울까요?`,
      message: `사진 ${t.photoCount}장에 붙은 태그 ${t.tagCount}개가 지워져요. 사진은 그대로 남아요.\n지우면 되돌릴 수 없어요.`,
      confirmLabel: '모두 삭제', danger: true,
    });
    if (!ok) return;
    try {
      const r = await apiCall('DELETE /admin/tags/{memberId}', { params: { memberId: t.memberId } });
      toast(`태그 ${r.data?.deleted ?? t.tagCount}개를 지웠어요.`, { kind: 'success' });
      setReload(n => n + 1);
    } catch (err) {
      toast(apiErrorMessage(err, '태그를 지우지 못했어요.'), { kind: 'error' });
    }
  };

  const orphan = tags.filter(t => !t.memberExists).length;

  return (
    <AdminLayout currentPageTitle="태그 관리">
      <div style={{ maxWidth: 1000 }}>
        <PageHead title="태그 관리" desc="사진에 태그된 사람을 회원별로 묶어 봅니다. 탈퇴한 회원을 가리키는 태그를 정리할 수 있어요." />
        <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <div style={{ ...card, minWidth: 140 }}>
            <div style={{ fontSize: 11, color: COLORS.textMuted }}>전체 태그</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: COLORS.text }}>{totalTags.toLocaleString()}</div>
          </div>
          <div style={{ ...card, minWidth: 140 }}>
            <div style={{ fontSize: 11, color: COLORS.textMuted }}>태그된 사람</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: COLORS.text }}>{tags.length.toLocaleString()}</div>
          </div>
          <div style={{ ...card, minWidth: 140 }}>
            <div style={{ fontSize: 11, color: COLORS.textMuted }}>탈퇴한 회원 태그</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: orphan > 0 ? COLORS.dangerText : COLORS.text }}>{orphan}</div>
          </div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input aria-label="태그 검색" placeholder="이름으로 찾기" value={q} onChange={e => setQ(e.target.value)} style={{ ...input, flex: '1 1 240px', maxWidth: 360 }} />
          <SmallButton type="submit">검색</SmallButton>
        </form>
        {error && <div role="alert" style={{ color: COLORS.dangerText, fontSize: 13, marginBottom: 10 }}>{error}</div>}
        <div style={tableWrap}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${COLORS.border}`, background: COLORS.surfaceDim }}>
                <th style={th}>태그된 사람</th><th style={th}>사진</th><th style={th}>태그 수</th><th style={th}>마지막 사용</th><th style={th} />
              </tr>
            </thead>
            <tbody>
              {loading ? <StateRow colSpan={5}>불러오는 중…</StateRow>
                : tags.length === 0 ? <StateRow colSpan={5}>{applied ? '찾는 태그가 없어요.' : '사람 태그가 아직 없어요.'}</StateRow>
                : tags.map(t => (
                  <tr key={t.memberId} style={{ borderBottom: `1px solid ${COLORS.fill}` }}>
                    <td style={td}>
                      {t.memberExists
                        ? <Link to={`/admin/members/${t.memberId}`} style={{ color: COLORS.text, fontWeight: 600 }}>{t.name}</Link>
                        : <span style={{ color: COLORS.text, fontWeight: 600 }}>{t.name}</span>}
                      {!t.memberExists && <span style={{ marginLeft: 6, fontSize: 11, color: COLORS.dangerText, fontWeight: 700 }}>탈퇴한 회원</span>}
                      {t.memberExists && t.currentName && t.currentName !== t.name && (
                        <span style={{ marginLeft: 6, fontSize: 11, color: COLORS.textMuted }}>지금 이름 {t.currentName}</span>
                      )}
                    </td>
                    <td style={td}>{t.photoCount}</td>
                    <td style={td}>{t.tagCount}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(t.lastUsedAt)}</td>
                    <td style={td}><SmallButton danger onClick={() => remove(t)}>모두 삭제</SmallButton></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
