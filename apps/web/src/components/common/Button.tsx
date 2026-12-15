import React, { useState } from 'react';
import { COLORS } from '../../constants/colors';

const SIZE = {
  sm: { height: 32, padding: '0 12px', fontSize: 13, fontWeight: 500, borderRadius: 8, letterSpacing: 0 },
  md: { height: 40, padding: '0 16px', fontSize: 14, fontWeight: 600, borderRadius: 8, letterSpacing: 0 },
  lg: { height: 48, padding: '0 20px', fontSize: 15, fontWeight: 600, borderRadius: 10, letterSpacing: '0.01em' },
};

const VARIANT = {
  primary:   { bg: COLORS.primary,  color: COLORS.surface,       border: 'none',                         hoverBg: COLORS.primaryDark,  hoverBorder: 'none' },
  secondary: { bg: COLORS.surface,  color: COLORS.primary,       border: `1px solid ${COLORS.primary}`,   hoverBg: COLORS.primaryLight, hoverBorder: `1px solid ${COLORS.primaryDark}` },
  ghost:     { bg: 'transparent',   color: COLORS.textSecondary, border: 'none',                         hoverBg: COLORS.fill,           hoverBorder: 'none' },
  danger:    { bg: COLORS.danger,   color: COLORS.surface,       border: 'none',                         hoverBg: COLORS.dangerDark,   hoverBorder: 'none' },
};

// ⑥ 로딩 버튼 — 회전 표시 + 호출 측 문구(예: "저장 중"). global.css의 spin keyframe 사용.
export function LoadingSpinner({ size = 16 }: { size?: number } = {}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6}
      strokeLinecap="round" aria-hidden="true" style={{ animation: 'spin 0.8s linear infinite', flexShrink: 0 }}>
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}

export default function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  fullWidth = false,
  children,
  style,
  onClick,
  type = 'button',
  ...rest
}: { variant?: string; size?: string; loading?: boolean; disabled?: boolean; fullWidth?: boolean; children?: React.ReactNode; style?: React.CSSProperties; onClick?: (...args: any[]) => any; type?: 'button' | 'submit' | 'reset'; [key: string]: any }) {
  const [hovered, setHovered] = useState(false);
  const [active, setActive] = useState(false);

  const sizeStyle = SIZE[size] || SIZE.md;
  const v = VARIANT[variant] || VARIANT.primary;
  const isDisabled = disabled || loading;

  const bg = hovered && !isDisabled ? v.hoverBg : v.bg;
  const border = hovered && !isDisabled ? v.hoverBorder : v.border;
  const focusRingColor = variant === 'danger' ? 'rgba(240,68,82,0.25)' : 'rgba(17,17,17,0.25)';

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setActive(false); }}
      onMouseDown={() => setActive(true)}
      onMouseUp={() => setActive(false)}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: loading ? 8 : undefined,
        width: fullWidth ? '100%' : 'auto',
        height: sizeStyle.height,
        padding: sizeStyle.padding,
        fontSize: sizeStyle.fontSize,
        fontWeight: sizeStyle.fontWeight,
        letterSpacing: sizeStyle.letterSpacing,
        borderRadius: sizeStyle.borderRadius,
        background: bg,
        color: v.color,
        border,
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.4 : loading ? 0.85 : 1,
        pointerEvents: isDisabled ? 'none' : 'auto',
        transform: active && !isDisabled ? 'scale(0.98)' : 'scale(1)',
        transition: 'background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease, opacity 0.15s ease',
        boxShadow: 'none',
        ...style,
      }}
      onFocus={(e) => { (e.target as HTMLElement).style.boxShadow = `0 0 0 3px ${focusRingColor}`; }}
      onBlur={(e) => { (e.target as HTMLElement).style.boxShadow = 'none'; }}
      {...rest}
    >
      {loading && <LoadingSpinner />}
      {children}
    </button>
  );
}
