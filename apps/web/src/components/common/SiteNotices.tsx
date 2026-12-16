import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Notice } from '@happiness/api-contract';
import { apiCall } from '../../api/typedApi';
import { COLORS } from '../../constants/colors';
import { isSafeInternalPath, safeHref } from '../../utils/safeUrl';
import BottomSheet from './BottomSheet';
import Button from './Button';

/**
 * 운영자 공지·배너·팝업(어드민 /admin/notices) — 일반 화면 맨 위.
 * 공지·배너는 닫으면 이 기기에선 다시 안 보이고, 팝업은 공지마다 한 번만.
 */
const seenKey = (n: Notice) => `site_notice_${n.id}_${n.updatedAt ?? ''}`;

function seen(n: Notice): boolean {
  try { return localStorage.getItem(seenKey(n)) === '1'; } catch { return false; }
}
function markSeen(n: Notice) {
  try { localStorage.setItem(seenKey(n), '1'); } catch { /* 저장 불가 기기 — 이번만 닫힘 */ }
}

function NoticeLink({ url, children, onClick }: { url: string; children: React.ReactNode; onClick?: () => void }) {
  const style: React.CSSProperties = { color: 'inherit', fontWeight: 700, textDecoration: 'underline', whiteSpace: 'nowrap' };
  if (isSafeInternalPath(url)) return <Link to={url} onClick={onClick} style={style}>{children}</Link>;
  const href = safeHref(url);
  if (!href) return null;
  return <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} style={style}>{children}</a>;
}

export default function SiteNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    apiCall('GET /notices/active')
      .then(r => { if (alive) setNotices(r.data ?? []); })
      .catch(() => { /* 공지는 부가 정보 — 실패해도 화면은 그대로 */ });
    return () => { alive = false; };
  }, []);

  const close = (n: Notice) => { markSeen(n); setTick(t => t + 1); };
  const strips = notices.filter(n => n.kind !== 'POPUP' && !seen(n));
  const popup = notices.find(n => n.kind === 'POPUP' && !seen(n));

  if (strips.length === 0 && !popup) return null;
  return (
    <>
      {strips.map(n => {
        const banner = n.kind === 'BANNER';
        return (
          <div
            key={n.id}
            role="status"
            style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: banner ? '12px 16px' : '9px 16px',
              background: banner ? COLORS.text : COLORS.fill, color: banner ? '#fff' : COLORS.text,
              fontSize: 13, lineHeight: 1.5, borderBottom: `1px solid ${COLORS.border}`,
            }}
          >
            <div style={{ flex: 1, minWidth: 0, maxWidth: 1080, margin: '0 auto', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
              <strong style={{ fontWeight: 700 }}>{n.title}</strong>
              {n.body && <span style={{ opacity: 0.85 }}>{n.body}</span>}
              {n.linkUrl && <NoticeLink url={n.linkUrl}>자세히</NoticeLink>}
            </div>
            <button
              type="button"
              aria-label={`"${n.title}" 닫기`}
              onClick={() => close(n)}
              style={{ flexShrink: 0, minWidth: 32, minHeight: 32, border: 'none', background: 'transparent', color: 'inherit', fontSize: 16, cursor: 'pointer' }}
            >
              ✕
            </button>
          </div>
        );
      })}
      {popup && (
        <BottomSheet
          title={popup.title}
          onClose={() => close(popup)}
          footer={(
            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', alignItems: 'center', padding: '12px 20px 20px' }}>
              {popup.linkUrl && <NoticeLink url={popup.linkUrl} onClick={() => markSeen(popup)}>자세히 보기</NoticeLink>}
              <Button onClick={() => close(popup)}>확인</Button>
            </div>
          )}
        >
          {popup.body
            ? <p style={{ fontSize: 14, color: COLORS.textSecondary, lineHeight: 1.6, whiteSpace: 'pre-line', padding: '4px 20px 4px' }}>{popup.body}</p>
            : <span />}
        </BottomSheet>
      )}
    </>
  );
}
