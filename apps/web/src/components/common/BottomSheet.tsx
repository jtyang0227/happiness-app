import React, { useCallback, useEffect, useRef, useState } from 'react';
import { COLORS } from '../../constants/colors';
import { shouldDismissSheet } from '../../utils/toast';

/**
 * 하단 시트 — vaul(MIT)의 동작만 참고해 직접 구현. 휴대폰(<768px)은 아래에서 올라오는 시트,
 * PC는 가운데 창. 손잡이·제목 줄을 끌어내리면 닫히고, 배경·Esc·✕로도 닫힌다.
 * 부모는 열 때 렌더하고 onClose에서 지운다(닫힘 애니메이션은 이 컴포넌트가 끝낸 뒤 onClose를 부른다).
 * DESIGN_PROMPTS/design/DESIGN_PROMPT_bottom-sheet-toast.md
 */
const EASE = 'cubic-bezier(0.32,0.72,0,1)';
const DURATION = 320;

function useIsPhone() {
  const query = '(max-width: 767px)';
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return Boolean(phone);
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export default function BottomSheet({ title, onClose, children, footer, maxWidth = 420 }: {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: number;
}) {
  const phone = useIsPhone();
  const [shown, setShown] = useState(false);     // 등장 애니메이션 끝 상태
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ startY: 0, lastY: 0, lastT: 0, velocity: 0, active: false });
  const closing = useRef(false);
  const titleId = useRef(`sheet-title-${Math.random().toString(36).slice(2, 8)}`).current;

  const requestClose = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setDragging(false);
    setShown(false);
    setTimeout(onClose, prefersReducedMotion() ? 0 : DURATION - 60);
  }, [onClose]);

  // 등장 + 스크롤 잠금 + 포커스 + Esc
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = requestAnimationFrame(() => { setShown(true); sheetRef.current?.focus(); });
    // 캡처 단계에서 먼저 받아 전파를 끊는다 — 사진 모달 위에 떴을 때 뒤 모달까지 닫지 않도록
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); requestClose(); } };
    document.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey, true);
      prevFocus?.focus?.();
    };
  }, [requestClose]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!phone || (e.target as HTMLElement).closest('button')) return;
    drag.current = { startY: e.clientY, lastY: e.clientY, lastT: performance.now(), velocity: 0, active: true };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d.active) return;
    const now = performance.now();
    const dt = Math.max(1, now - d.lastT);
    d.velocity = (e.clientY - d.lastY) / dt;
    d.lastY = e.clientY;
    d.lastT = now;
    const dy = e.clientY - d.startY;
    // 위로는 살짝만 늘어나게(고무줄), 아래로는 손가락을 그대로 따라감
    setDragY(dy < 0 ? -Math.sqrt(-dy) * 2 : dy);
  };
  const onPointerUp = () => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    const height = sheetRef.current?.offsetHeight ?? 400;
    if (shouldDismissSheet(dragY, d.velocity, height)) requestClose();
    else { setDragging(false); setDragY(0); }
  };

  const reduce = prefersReducedMotion();
  const sheetTransform = phone
    ? (shown ? `translateY(${Math.max(dragY, -12)}px)` : 'translateY(100%)')
    : (shown ? 'none' : 'scale(0.97)');
  const transition = dragging ? 'none' : reduce
    ? `opacity ${DURATION}ms ease`
    : `transform ${DURATION}ms ${EASE}, opacity ${DURATION}ms ease`;

  return (
    <div onClick={requestClose} style={{
      position: 'fixed', inset: 0, zIndex: 2000,
      background: `rgba(0,0,0,${shown ? 0.45 * (phone ? Math.max(0.2, 1 - dragY / 400) : 1) : 0})`,
      transition: dragging ? 'none' : `background ${DURATION}ms ease`,
      display: 'flex', alignItems: phone ? 'flex-end' : 'center', justifyContent: 'center',
      padding: phone ? 0 : 16,
    }}>
      <div ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: phone ? '100%' : maxWidth, maxHeight: phone ? '88vh' : '80vh',
          display: 'flex', flexDirection: 'column', boxSizing: 'border-box', outline: 'none',
          background: COLORS.surface, color: COLORS.text,
          borderRadius: phone ? '20px 20px 0 0' : 16,
          boxShadow: '0 12px 40px rgba(0,0,0,0.12)',
          paddingBottom: phone ? 'env(safe-area-inset-bottom, 0px)' : 0,
          transform: reduce && phone ? 'none' : sheetTransform,
          opacity: shown ? 1 : (reduce || !phone ? 0 : 1),
          transition,
        }}>
        <div onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          style={{ touchAction: phone ? 'none' : 'auto', cursor: phone ? 'grab' : 'default', flexShrink: 0 }}>
          {phone && (
            <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'center', paddingTop: 10 }}>
              <span style={{ width: 40, height: 5, borderRadius: 999, background: COLORS.primaryTonal }} />
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: phone ? '6px 8px 4px 20px' : '12px 8px 4px 20px' }}>
            <h2 id={titleId} style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: COLORS.text }}>{title}</h2>
            <button type="button" onClick={requestClose} aria-label="닫기" style={{
              width: 44, height: 44, border: 'none', background: 'transparent', cursor: 'pointer', color: COLORS.text,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0,
            }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" /></svg>
            </button>
          </div>
        </div>
        <div style={{ overflowY: 'auto', overscrollBehavior: 'contain', flex: '1 1 auto', minHeight: 0 }}>{children}</div>
        {footer && <div style={{ flexShrink: 0 }}>{footer}</div>}
      </div>
    </div>
  );
}
