import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AdminLayout from '../../components/layout/AdminLayout';
import { apiCall } from '../../api/typedApi';
import type { AdminMemberDetail } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import { apiErrorMessage } from '../../utils/errorMessage';
import { card, fmt, PageHead } from '../../components/admin/adminUi';

const AUTH_LABEL: Record<string, string> = { SA: '관리자', WM: '관리자', US: '회원' };
const COUNT_ITEMS: [keyof AdminMemberDetail['counts'], string][] = [
  ['photos', '사진'], ['series', '작업'], ['inquiries', '받은 문의'], ['bookings', '예약'],
  ['gatheringsCreated', '만든 모임'], ['gatheringsJoined', '참여 모임'], ['comments', '댓글'],
  ['reportsAgainst', '받은 신고'], ['followers', '팔로워'], ['following', '팔로잉'],
];

const section: React.CSSProperties = { ...card, padding: 18, marginBottom: 16 };
const h2: React.CSSProperties = { fontSize: 14, fontWeight: 800, color: COLORS.text, marginBottom: 12 };

/** 앱 /admin/members/:id — 회원 한 명의 정보·숫자·최근 사진·작업·받은 문의(연락처는 서버가 가림) */
export default function AdminMemberDetailPage() {
  const { id } = useParams();
  const [data, setData] = useState<AdminMemberDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    apiCall('GET /admin/members/{id}/detail', { params: { id: id ?? '' } })
      .then(r => setData(r.data))
      .catch(err => setError(apiErrorMessage(err, '회원 정보를 불러오지 못했어요.')));
  }, [id]);

  const m = data?.member;
  return (
    <AdminLayout currentPageTitle="회원 상세">
      <div style={{ maxWidth: 1000 }}>
        <Link to="/admin/members" style={{ fontSize: 13, color: COLORS.textSecondary, textDecoration: 'none' }}>← 회원 목록</Link>
        <div style={{ height: 12 }} />
        {error && <div role="alert" style={{ ...card, color: COLORS.dangerText, fontSize: 13 }}>{error}</div>}
        {!data && !error && <div style={{ ...card, color: COLORS.textMuted, fontSize: 13 }}>불러오는 중…</div>}
        {m && data && (
          <>
            <div style={{ ...section, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{
                width: 64, height: 64, borderRadius: '50%', background: COLORS.text, color: '#fff', overflow: 'hidden',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 800, flexShrink: 0,
              }}>
                {m.avatarUrl ? <img src={m.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : m.name?.charAt(0)}
              </div>
              <div style={{ flex: 1, minWidth: 200 }}>
                <PageHead title={m.name} />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: -14 }}>
                  <Badge>{AUTH_LABEL[m.authority] ?? m.authority}</Badge>
                  <Badge danger={m.status === 'SUSPENDED'}>{m.status === 'SUSPENDED' ? '정지됨' : '활성'}</Badge>
                  {m.provider && <Badge>{m.provider} 가입</Badge>}
                  <Badge>{m.publicProfile ? '공개 프로필' : '비공개 프로필'}</Badge>
                </div>
              </div>
              {m.profileName && (
                <a href={`/portfolio/${m.profileName}`} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: COLORS.text, fontWeight: 700 }}>
                  내 페이지 보기 ↗
                </a>
              )}
            </div>

            <div style={section}>
              <h2 style={h2}>기본 정보</h2>
              <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, max-content) 1fr', gap: '8px 16px', fontSize: 13, margin: 0 }}>
                <Row k="회원 번호" v={String(m.id)} />
                <Row k="이메일" v={m.email} />
                <Row k="전화" v={m.tel || '-'} />
                <Row k="주소" v={m.profileName ? `/portfolio/${m.profileName}` : '-'} />
                <Row k="지역" v={m.location || '-'} />
                <Row k="가입" v={fmt(m.createdAt)} />
                <Row k="마지막 로그인" v={fmt(m.lastLoginAt)} />
                <Row k="소개" v={m.bio || '-'} />
              </dl>
              <div style={{ marginTop: 12, fontSize: 12 }}>
                <Link to={`/admin/audit?target=${m.id}`} style={{ color: COLORS.textSecondary }}>이 회원 정보를 본 관리자 기록</Link>
                {' · '}
                <Link to={`/admin/audit?memberId=${m.id}`} style={{ color: COLORS.textSecondary }}>이 회원의 로그인 기록</Link>
              </div>
            </div>

            <div style={{ ...section, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10 }}>
              {COUNT_ITEMS.map(([k, label]) => (
                <div key={k} style={{ background: COLORS.surfaceDim, borderRadius: 10, padding: '10px 12px' }}>
                  <div style={{ fontSize: 11, color: COLORS.textMuted, marginBottom: 2 }}>{label}</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: k === 'reportsAgainst' && data.counts[k] > 0 ? COLORS.dangerText : COLORS.text }}>
                    {data.counts[k].toLocaleString()}
                  </div>
                </div>
              ))}
            </div>

            <div style={section}>
              <h2 style={h2}>최근 사진 {data.photos.length > 0 && <span style={{ color: COLORS.textMuted, fontWeight: 600 }}>{data.photos.length}장</span>}</h2>
              {data.photos.length === 0 ? <Empty>올린 사진이 없어요.</Empty> : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 8 }}>
                  {data.photos.map(p => (
                    <a key={p.id} href={`/photo/${p.id}`} target="_blank" rel="noreferrer" title={p.title}
                      style={{ display: 'block', aspectRatio: '1', borderRadius: 8, overflow: 'hidden', background: COLORS.fill }}>
                      <img src={p.thumbnailUrl || p.imageUrl} alt={p.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
              <div style={section}>
                <h2 style={h2}>작업</h2>
                {data.series.length === 0 ? <Empty>작업이 없어요.</Empty> : (
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                    {data.series.map(s => (
                      <li key={s.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '7px 0', borderBottom: `1px solid ${COLORS.fill}`, fontSize: 13 }}>
                        <span style={{ color: COLORS.text }}>{s.title}{s.draft && <span style={{ color: COLORS.textMuted }}> · 초안</span>}</span>
                        <span style={{ color: COLORS.textMuted, fontSize: 12, whiteSpace: 'nowrap' }}>{fmt(s.updatedAt).slice(0, 10)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div style={section}>
                <h2 style={h2}>받은 문의</h2>
                {data.inquiries.length === 0 ? <Empty>받은 문의가 없어요.</Empty> : (
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                    {data.inquiries.map(q => (
                      <li key={q.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '7px 0', borderBottom: `1px solid ${COLORS.fill}`, fontSize: 13 }}>
                        <span style={{ color: COLORS.text }}>
                          {!q.isRead && <span style={{ color: COLORS.dangerText, fontWeight: 700 }}>● </span>}
                          {q.senderName}{q.shootType && <span style={{ color: COLORS.textMuted }}> · {q.shootType}</span>}
                        </span>
                        <span style={{ color: COLORS.textMuted, fontSize: 12, whiteSpace: 'nowrap' }}>{fmt(q.createdAt).slice(0, 10)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt style={{ color: COLORS.textMuted }}>{k}</dt>
      <dd style={{ margin: 0, color: COLORS.text, whiteSpace: 'pre-line', wordBreak: 'break-word' }}>{v}</dd>
    </>
  );
}

function Badge({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <span style={{
      padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700,
      background: danger ? COLORS.dangerDark : COLORS.fill, color: danger ? '#fff' : COLORS.textSecondary,
    }}>{children}</span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p style={{ fontSize: 13, color: COLORS.textMuted, margin: 0 }}>{children}</p>;
}
