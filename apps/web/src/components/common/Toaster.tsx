import React, { useEffect, useRef, useState } from 'react';
import { COLORS } from '../../constants/colors';
import { subscribeToasts, dismissToast, type ToastItem } from '../../utils/toast';

/**
 * 화면 위 가운데 알림 — sonner 패턴(흰 카드·되돌리기 글자 버튼·마우스 올리면 멈춤).
 * App에 하나만 둔다. 호출은 utils/toast.ts의 toast().
 */
function Icon({ kind }: { kind: ToastItem['kind'] }) {
  if (kind === 'error') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={COLORS.danger} strokeWidth="2.2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'info') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={COLORS.text} strokeWidth="2.2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={COLORS.text} strokeWidth="2.4" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ToastRow({ item, paused }: { item: ToastItem; paused: boolean }) {
  const left = useRef(item.duration);
  const startedAt = useRef(0);

  useEffect(() => {
    if (paused) return undefined;
    startedAt.current = Date.now();
    const t = setTimeout(() => dismissToast(item.id), left.current);
    return () => { clearTimeout(t); left.current -= Date.now() - startedAt.current; };
  }, [paused, item.id]);

  return (
    <div className="hp-toast" role={item.kind === 'error' ? 'alert' : 'status'} style={{
      display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, boxSizing: 'border-box',
      padding: '8px 8px 8px 14px', background: COLORS.surface, border: `1px solid ${COLORS.border}`,
      borderRadius: 12, boxShadow: '0 6px 24px rgba(0,0,0,0.10)', color: COLORS.text,
      fontSize: 14, fontWeight: 600, lineHeight: 1.4, pointerEvents: 'auto', maxWidth: '100%',
    }}>
      <Icon kind={item.kind} />
      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{item.message}</span>
      {item.action && (
        <button type="button" onClick={() => { dismissToast(item.id); item.action.onClick(); }} style={{
          border: 'none', background: 'none', cursor: 'pointer', font: 'inherit', fontSize: 14, fontWeight: 700,
          color: COLORS.text, textDecoration: 'underline', textUnderlineOffset: 3, padding: '8px 6px', flexShrink: 0,
        }}>{item.action.label}</button>
      )}
      <button type="button" aria-label="알림 닫기" onClick={() => dismissToast(item.id)} style={{
        width: 32, height: 32, border: 'none', background: 'none', cursor: 'pointer', color: COLORS.textMuted,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0,
      }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}

export default function Toaster() {
  const [list, setList] = useState<ToastItem[]>([]);
  const [paused, setPaused] = useState(false);
  useEffect(() => subscribeToasts(setList), []);
  if (list.length === 0) return null;
  return (
    <div aria-live="polite" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} style={{
      position: 'fixed', top: 'calc(12px + env(safe-area-inset-top, 0px))', left: '50%', transform: 'translateX(-50%)',
      zIndex: 3000, width: 'min(420px, calc(100vw - 24px))', display: 'flex', flexDirection: 'column', gap: 8,
      pointerEvents: 'none',
    }}>
      <style>{`
        @keyframes hpToastIn { from { opacity: 0; transform: translateY(-12px) scale(0.98); } to { opacity: 1; transform: none; } }
        .hp-toast { animation: hpToastIn 0.28s cubic-bezier(0.32,0.72,0,1) both; }
        @media (prefers-reduced-motion: reduce) { @keyframes hpToastIn { from { opacity: 0; } to { opacity: 1; } } }
      `}</style>
      {list.map(t => <ToastRow key={t.id} item={t} paused={paused} />)}
    </div>
  );
}
