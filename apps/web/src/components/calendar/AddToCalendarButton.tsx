import React, { useEffect, useRef, useState } from 'react';
import { COLORS } from '../../constants/colors';
import { calendarApi, googleCalendarUrl, ScheduleEvent } from '../../services/calendarApi';
import { apiErrorMessage } from '../../utils/errorMessage';

type CalendarTarget = Pick<ScheduleEvent, 'type' | 'targetId' | 'title' | 'start' | 'end' | 'allDay' | 'location' | 'description' | 'path'>;

/**
 * "캘린더에 추가" — 누르면 작은 메뉴: Google 캘린더(새 창) / Apple·Outlook 등(.ics 파일).
 * variant: 'text'(카드 안 작은 링크형) | 'button'(보조 버튼형)
 */
export default function AddToCalendarButton({ event, variant = 'button', label = '📅 캘린더에 추가' }: { event: CalendarTarget; variant?: 'text' | 'button'; label?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const firstItemRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    firstItemRef.current?.focus();
    const onDown = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open]);

  async function downloadIcs() {
    setBusy(true);
    setError('');
    try {
      await calendarApi.downloadOne(event.type, event.targetId);
      setOpen(false);
    } catch (e) {
      setError(apiErrorMessage(e, '파일을 받지 못했어요. 잠시 후 다시 시도해 주세요.'));
    } finally {
      setBusy(false);
    }
  }

  const trigger = variant === 'text'
    ? { padding: '6px 8px', border: 'none', background: 'transparent', color: COLORS.primary, fontSize: 13, fontWeight: 700 }
    : { padding: '9px 14px', border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text, fontSize: 13, fontWeight: 700 };
  const item: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '11px 14px', boxSizing: 'border-box',
    border: 'none', background: 'transparent', color: COLORS.text, fontSize: 14, fontWeight: 600, textAlign: 'left',
    textDecoration: 'none', cursor: 'pointer', borderRadius: 8,
  };

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-block' }} onClick={e => e.stopPropagation()}>
      <button
        type="button"
        className="atc-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        style={{ ...trigger, borderRadius: 10, cursor: 'pointer', whiteSpace: 'nowrap' }}
      >
        {label}
      </button>
      {open && (
        <div role="menu" aria-label="캘린더에 추가" style={{
          position: 'absolute', left: 0, top: 'calc(100% + 6px)', zIndex: 30, width: 236, padding: 6,
          background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 12,
          boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
        }}>
          <a ref={firstItemRef} role="menuitem" className="atc-item" href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer"
            onClick={() => setOpen(false)} style={item}>
            🗓 Google 캘린더
          </a>
          <button role="menuitem" type="button" className="atc-item" onClick={downloadIcs} disabled={busy} style={{ ...item, opacity: busy ? 0.6 : 1 }}>
            📄 {busy ? '파일 만드는 중…' : 'Apple·Outlook (.ics 파일)'}
          </button>
          {error && <p role="alert" style={{ margin: '4px 10px 6px', fontSize: 12, color: COLORS.dangerText }}>{error}</p>}
        </div>
      )}
      <style>{`
        .atc-trigger:hover { background: ${COLORS.surfaceDim} !important; }
        .atc-trigger:active { transform: scale(0.98); }
        .atc-trigger:focus-visible, .atc-item:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .atc-item:hover { background: ${COLORS.surfaceDim} !important; }
      `}</style>
    </div>
  );
}
