import React, { useEffect, useState } from 'react';
import { COLORS } from '../../constants/colors';
import Button from '../common/Button';
import { calendarApi } from '../../services/calendarApi';
import { apiErrorMessage } from '../../utils/errorMessage';

const fmt = (s: string | null) => (s ? `${Number(s.slice(5, 7))}월 ${Number(s.slice(8, 10))}일 ${s.slice(11, 16)}` : null);

/**
 * 캘린더 구독(자동 동기화) — 한 번 구독하면 새로 참여한 출사·확정된 예약/약속이 캘린더 앱에 저절로 들어간다.
 * 주소 원문은 만들 때만 보여 준다(서버는 해시만 저장). 다시 만들기·끊기는 한 번 더 확인.
 */
export default function CalendarSubscribeCard() {
  const [status, setStatus] = useState<{ active: boolean; createdAt: string | null; lastUsedAt: string | null } | null>(null);
  const [urls, setUrls] = useState<{ url: string; webcalUrl: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<null | 'reissue' | 'revoke'>(null);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    calendarApi.feedStatus().then(setStatus).catch(() => setStatus({ active: false, createdAt: null, lastUsedAt: null }));
  }, []);

  async function issue() {
    setBusy(true); setMsg(''); setConfirming(null);
    try {
      const r = await calendarApi.issueFeed();
      setUrls({ url: r.url, webcalUrl: r.webcalUrl });
      setStatus({ active: true, createdAt: r.createdAt, lastUsedAt: null });
    } catch (e) {
      setMsg(apiErrorMessage(e, '구독 주소를 만들지 못했어요. 잠시 후 다시 시도해 주세요.'));
    } finally { setBusy(false); }
  }
  async function revoke() {
    setBusy(true); setMsg(''); setConfirming(null);
    try {
      await calendarApi.revokeFeed();
      setUrls(null);
      setStatus({ active: false, createdAt: null, lastUsedAt: null });
      setMsg('구독을 끊었어요. 캘린더 앱에서도 이 캘린더를 지워 주세요.');
    } catch (e) {
      setMsg(apiErrorMessage(e, '구독을 끊지 못했어요. 잠시 후 다시 시도해 주세요.'));
    } finally { setBusy(false); }
  }
  async function copy() {
    if (!urls) return;
    try { await navigator.clipboard.writeText(urls.url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setMsg('복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.'); }
  }

  const link: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', padding: '9px 14px', borderRadius: 10, border: `1px solid ${COLORS.border}`,
    background: COLORS.surface, color: COLORS.text, fontSize: 13, fontWeight: 700, textDecoration: 'none' };

  return (
    <section aria-labelledby="sub-title" style={{ padding: '16px 16px 14px', borderRadius: 14, background: COLORS.surface, border: `1px solid ${COLORS.border}`, marginBottom: 18 }}>
      <h2 id="sub-title" style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700, color: COLORS.text }}>📡 캘린더 구독 (자동 동기화)</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.6, color: COLORS.textSecondary }}>
        한 번 구독해 두면 새로 참여한 출사, 확정된 예약·약속이 Google·Apple 캘린더에 저절로 들어가요(캘린더 앱이 몇 시간마다 새로 가져가요).
      </p>

      {status === null ? (
        <div aria-busy="true" style={{ height: 36, borderRadius: 10, background: COLORS.surfaceDim }} />
      ) : urls ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input readOnly aria-label="구독 주소" value={urls.url} onFocus={e => e.currentTarget.select()} style={{
              flex: 1, minWidth: 0, padding: '9px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, background: COLORS.surfaceDim, fontSize: 12, color: COLORS.text,
            }} />
            <Button variant="secondary" size="sm" onClick={copy}>{copied ? '복사됨 ✓' : '복사'}</Button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(urls.webcalUrl)}`} target="_blank" rel="noopener noreferrer" style={link}>🗓 Google 캘린더에서 구독</a>
            <a href={urls.webcalUrl} style={link}>🍎 Apple 캘린더에서 구독</a>
          </div>
          <p role="note" style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: '#B45309' }}>
            이 주소를 아는 사람은 내 일정을 볼 수 있어요. 남에게 보내지 말고, 새 나갔다면 "주소 다시 만들기"를 눌러 주세요. 주소는 지금만 보여요.
          </p>
        </div>
      ) : status.active ? (
        <p style={{ margin: '0 0 2px', fontSize: 13, color: COLORS.textSecondary }}>
          ✓ 구독 중 · {fmt(status.createdAt)} 만듦{status.lastUsedAt ? ` · 마지막 동기화 ${fmt(status.lastUsedAt)}` : ' · 아직 캘린더 앱이 가져가지 않았어요'}
        </p>
      ) : (
        <Button size="sm" loading={busy} onClick={issue}>{busy ? '만드는 중' : '구독 주소 만들기'}</Button>
      )}

      {status?.active && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {confirming ? (
            <>
              <span style={{ width: '100%', fontSize: 13, color: COLORS.text }}>
                {confirming === 'reissue' ? '지금 주소는 바로 끊기고 새 주소가 만들어져요. 캘린더 앱에서 다시 구독해야 해요.' : '구독을 끊으면 캘린더 앱이 더는 일정을 받지 못해요.'}
              </span>
              <Button variant={confirming === 'revoke' ? 'danger' : 'primary'} size="sm" loading={busy} onClick={confirming === 'reissue' ? issue : revoke}>
                {confirming === 'reissue' ? '새 주소 만들기' : '구독 끊기'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(null)}>취소</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={() => setConfirming('reissue')}>주소 다시 만들기</Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming('revoke')} style={{ color: COLORS.dangerText }}>구독 끊기</Button>
            </>
          )}
        </div>
      )}
      {msg && <p role="status" style={{ margin: '10px 0 0', fontSize: 13, color: COLORS.textSecondary }}>{msg}</p>}
    </section>
  );
}
