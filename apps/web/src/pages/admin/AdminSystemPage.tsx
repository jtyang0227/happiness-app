import React, { useCallback, useEffect, useState } from 'react';
import SegmentedControl from '../../components/common/SegmentedControl';
import AdminLayout from '../../components/layout/AdminLayout';
import { apiCall } from '../../api/typedApi';
import type { AdminSystemStatus } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import { apiErrorMessage } from '../../utils/errorMessage';
import { card, PageHead, SmallButton, tableWrap, td, th } from '../../components/admin/adminUi';

type Metric = 'signups' | 'photos' | 'gatherings' | 'logins';
const METRICS: { key: Metric; label: string }[] = [
  { key: 'signups', label: '가입' }, { key: 'photos', label: '사진' }, { key: 'gatherings', label: '모임' }, { key: 'logins', label: '로그인' },
];
const TABLE_LABELS: Record<string, string> = {
  members: '회원', photos: '사진', series: '작업', comments: '댓글', gatherings: '모임', bookings: '예약', inquiries: '문의', auditLogs: '접속 기록',
};

function uptime(sec: number) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d}일 ${h}시간` : h > 0 ? `${h}시간 ${m}분` : `${m}분`;
}

function bytes(n: number | null) {
  if (n == null) return '-';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

/** 앱 /admin/system — 서버·DB·Redis 상태 + 최근 14일 가입·사진·모임·로그인 */
export default function AdminSystemPage() {
  const [data, setData] = useState<AdminSystemStatus | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [metric, setMetric] = useState<Metric>('signups');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    apiCall('GET /admin/system')
      .then(r => setData(r.data))
      .catch(err => setError(apiErrorMessage(err, '상태를 불러오지 못했어요.')))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const max = data ? Math.max(1, ...data.daily.map(d => d[metric])) : 1;
  const sum = data ? data.daily.reduce((s, d) => s + d[metric], 0) : 0;

  return (
    <AdminLayout currentPageTitle="시스템·통계">
      <div style={{ maxWidth: 1000 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <PageHead title="시스템·통계" desc="API 서버와 DB 상태, 최근 14일 활동을 봅니다." />
          <SmallButton onClick={load} disabled={loading}>{loading ? '확인 중…' : '다시 확인'}</SmallButton>
        </div>
        {error && <div role="alert" style={{ ...card, color: COLORS.dangerText, fontSize: 13 }}>{error}</div>}
        {data && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, marginBottom: 16 }}>
              <Status label="API 서버" ok sub={`${data.commit ? `버전 ${data.commit} · ` : ''}켜진 지 ${uptime(data.uptimeSeconds)}`} />
              <Status label="DB" ok={data.database.ok} sub={`${data.database.latencyMs}ms · ${bytes(data.database.sizeBytes)}`} />
              <Status label="Redis" ok={data.redis.ok} warn={!data.redis.configured} sub={data.redis.configured ? (data.redis.ok ? '연결됨' : '응답 없음') : '설정 안 됨(메모리 사용)'} />
              <Status label="메일" ok={data.mailConfigured} warn={!data.mailConfigured} sub={data.mailConfigured ? '설정됨' : '설정 안 됨'} />
              <Status label="AI(Gemini)" ok={data.aiConfigured} warn={!data.aiConfigured} sub={data.aiConfigured ? '설정됨' : '기본 문구로 대신'} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
              <Num label="24시간 로그인" value={data.last24h.loginSuccess} />
              <Num label="24시간 로그인 실패" value={data.last24h.loginFailure} danger={data.last24h.loginFailure > 50} />
              <Num label="24시간 관리자 작업" value={data.last24h.adminActions} />
            </div>

            <div style={{ ...card, padding: 18, marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                <h2 style={{ fontSize: 14, fontWeight: 800, color: COLORS.text }}>최근 14일 · 합계 {sum.toLocaleString()}</h2>
                <SegmentedControl<Metric> ariaLabel="통계 종류" size="sm" value={metric} onChange={setMetric}
                  options={METRICS.map(m => ({ value: m.key, label: m.label }))} style={{ width: 260 }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 140 }}>
                {data.daily.map(d => (
                  <div key={d.date} title={`${d.date} · ${d[metric]}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                    <span style={{ fontSize: 10, color: COLORS.textMuted }}>{d[metric] || ''}</span>
                    <div style={{ width: '100%', maxWidth: 28, height: `${(d[metric] / max) * 100}px`, minHeight: d[metric] ? 3 : 1, background: d[metric] ? COLORS.text : COLORS.border, borderRadius: 4 }} />
                    <span style={{ fontSize: 10, color: COLORS.textMuted }}>{d.date.slice(8)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={tableWrap}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr style={{ background: COLORS.surfaceDim, borderBottom: `1px solid ${COLORS.border}` }}><th style={th}>표</th><th style={th}>행 수</th></tr></thead>
                <tbody>
                  {Object.entries(data.tables).map(([k, v]) => (
                    <tr key={k} style={{ borderBottom: `1px solid ${COLORS.fill}` }}>
                      <td style={{ ...td, color: COLORS.text }}>{TABLE_LABELS[k] ?? k}</td>
                      <td style={td}>{v.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

function Status({ label, ok, warn, sub }: { label: string; ok: boolean; warn?: boolean; sub: string }) {
  const color = ok ? COLORS.successText : warn ? COLORS.textSecondary : COLORS.dangerText;
  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
        <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
        <span style={{ fontSize: 13, fontWeight: 800, color: COLORS.text }}>{label}</span>
        <span style={{ fontSize: 11, fontWeight: 700, color }}>{ok ? '정상' : warn ? '꺼짐' : '문제'}</span>
      </div>
      <div style={{ fontSize: 12, color: COLORS.textMuted }}>{sub}</div>
    </div>
  );
}

function Num({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 11, color: COLORS.textMuted, marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800, color: danger ? COLORS.dangerText : COLORS.text }}>{value.toLocaleString()}</div>
    </div>
  );
}
