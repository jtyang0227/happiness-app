import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '../../components/layout/AdminLayout';
import { apiCall } from '../../api/typedApi';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { COLORS } from '../../constants/colors';
import { apiErrorMessage } from '../../utils/errorMessage';

export default function AdminMembersPage() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    apiCall('GET /auth/members')
      .then(res => setMembers(res.data ?? []))
      .catch(() => setMembers([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = members.filter(m =>
    !search ||
    m.name?.toLowerCase().includes(search.toLowerCase()) ||
    m.email?.toLowerCase().includes(search.toLowerCase())
  );

  const handleRoleChange = async (member) => {
    const nextRole = member.role === 'ADMIN' ? 'USER' : 'ADMIN';
    if (!(await confirmDialog({ title: `${member.name}님의 권한을 ${nextRole}로 바꿀까요?`, confirmLabel: '바꾸기' }))) return;
    try {
      await apiCall('PUT /auth/member/{id}/role', { params: { id: member.id }, body: { role: nextRole } });
      setMembers(prev => prev.map(m => m.id === member.id ? { ...m, role: nextRole } : m));
    } catch (e) {
      toast(apiErrorMessage(e, '권한을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'), { kind: 'error' });
    }
  };

  const handleStatusChange = async (member) => {
    const suspend = member.status !== 'SUSPENDED';
    const msg = suspend
      ? { title: `「${member.name}」 회원을 정지할까요?`, message: '정지하면 로그인할 수 없고, 로그인된 기기도 곧 로그아웃됩니다.', confirmLabel: '정지', danger: true }
      : { title: `「${member.name}」 회원의 정지를 해제할까요?`, confirmLabel: '해제' };
    if (!(await confirmDialog(msg))) return;
    try {
      const res = await apiCall('PUT /auth/member/{id}/status', { params: { id: member.id }, body: { status: suspend ? 'SUSPENDED' : 'ACTIVE' } });
      const next = res.data.status ?? (suspend ? 'SUSPENDED' : 'ACTIVE');
      setMembers(prev => prev.map(m => m.id === member.id ? { ...m, status: next } : m));
    } catch (err) {
      toast(apiErrorMessage(err, '상태를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'), { kind: 'error' });
    }
  };

  const handleDelete = async (member) => {
    if (!(await confirmDialog({ title: `「${member.name}」 회원을 삭제할까요?`, message: '회원의 사진과 활동 기록이 함께 지워지고, 되돌릴 수 없어요.', confirmLabel: '삭제', danger: true }))) return;
    if (!(await confirmDialog({ title: '정말 삭제할까요?', message: `「${member.name}」 회원의 모든 데이터가 지워집니다.`, confirmLabel: '영구 삭제', danger: true }))) return;
    try {
      await apiCall('DELETE /auth/member/{id}', { params: { id: member.id } });
      setMembers(prev => prev.filter(m => m.id !== member.id));
      setConfirmDelete(null);
    } catch (e) {
      toast(apiErrorMessage(e, '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'), { kind: 'error' });
    }
  };

  return (
    <AdminLayout currentPageTitle="회원 관리">
      <div style={{ maxWidth: 1000 }}>
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: COLORS.text, marginBottom: 4 }}>회원 관리</h1>
          <p style={{ fontSize: 13, color: COLORS.textMuted }}>총 {members.length}명</p>
        </div>

        {/* 검색 */}
        <div style={{ marginBottom: 16 }}>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="이름 또는 이메일 검색..."
            style={{
              width: '100%', maxWidth: 360, padding: '9px 14px', borderRadius: 10,
              border: `1.5px solid ${COLORS.border}`, fontSize: 13, color: COLORS.text, outline: 'none',
            }}
          />
        </div>

        {/* 테이블 */}
        <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${COLORS.border}`, overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: '40px 0', textAlign: 'center', color: COLORS.textMuted }}>불러오는 중...</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: '40px 0', textAlign: 'center', color: COLORS.textMuted }}>결과 없음</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${COLORS.border}`, background: COLORS.surfaceDim }}>
                  {['ID', '이름', '이메일', '권한', '상태', '가입일', '관리'].map(h => (
                    <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((m, i) => (
                  <tr key={m.id} style={{ borderBottom: i < filtered.length - 1 ? `1px solid ${COLORS.fill}` : 'none' }}>
                    <td style={{ padding: '12px 14px', fontSize: 12, color: COLORS.textMuted }}>{m.id}</td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{
                          width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                          background: 'linear-gradient(135deg, #111111, #333333)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 11, fontWeight: 700, color: '#fff', overflow: 'hidden',
                        }}>
                          {m.avatarUrl
                            ? <img src={m.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : m.name?.charAt(0)}
                        </div>
                        <Link to={`/admin/members/${m.id}`} style={{ fontSize: 13, fontWeight: 600, color: COLORS.text }}>{m.name}</Link>
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px', fontSize: 12, color: COLORS.textSecondary }}>{m.email}</td>
                    <td style={{ padding: '12px 14px' }}>
                      <span style={{
                        padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                        background: m.role === 'ADMIN' ? '#F2F2F2' : COLORS.surfaceDim,
                        color: m.role === 'ADMIN' ? '#111111' : COLORS.textMuted,
                        border: `1px solid ${m.role === 'ADMIN' ? 'rgba(17,17,17,0.2)' : COLORS.border}`,
                      }}>{m.role || 'USER'}</span>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <span style={{
                        padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                        background: m.status === 'SUSPENDED' ? '#fff5f5' : COLORS.surfaceDim,
                        color: m.status === 'SUSPENDED' ? '#e53e3e' : COLORS.textSecondary,
                        border: `1px solid ${m.status === 'SUSPENDED' ? '#fecaca' : COLORS.border}`,
                      }}>{m.status === 'SUSPENDED' ? '정지' : '정상'}</span>
                    </td>
                    <td style={{ padding: '12px 14px', fontSize: 12, color: COLORS.textMuted }}>
                      {m.createdAt ? new Date(m.createdAt).toLocaleDateString('ko-KR') : '-'}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          onClick={() => handleRoleChange(m)}
                          style={{
                            padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                            border: `1.5px solid ${COLORS.border}`, background: '#fff',
                            color: COLORS.textSecondary, cursor: 'pointer',
                          }}
                        >
                          {m.role === 'ADMIN' ? '→ USER' : '→ ADMIN'}
                        </button>
                        <button
                          onClick={() => handleStatusChange(m)}
                          style={{
                            padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                            border: `1.5px solid ${m.status === 'SUSPENDED' ? COLORS.border : '#fecaca'}`, background: '#fff',
                            color: m.status === 'SUSPENDED' ? COLORS.textSecondary : '#e53e3e', cursor: 'pointer',
                          }}
                        >{m.status === 'SUSPENDED' ? '정지 해제' : '정지'}</button>
                        <button
                          onClick={() => handleDelete(m)}
                          style={{
                            padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                            border: '1.5px solid #fecaca', background: '#fff5f5',
                            color: '#e53e3e', cursor: 'pointer',
                          }}
                        >삭제</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
