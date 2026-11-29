import React from 'react';
import { COLORS } from '../../constants/colors';
import EmptyGlyph from './EmptyGlyph';

export default function EmptyState({
  icon = '✦',
  title,
  description,
  actionLabel,
  onAction,
  theme = 'light',
  style: extraStyle,
}: { icon?: string; title?: any; description?: any; actionLabel?: any; onAction?: (...args: any[]) => any; theme?: string; style?: React.CSSProperties }) {
  const isDark = theme === 'dark';
  const textColor = isDark ? '#F5F5F5' : COLORS.text;
  const subColor = isDark ? 'rgba(255,255,255,0.48)' : COLORS.textMuted;

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '64px 24px', textAlign: 'center',
      ...extraStyle,
    }}>
      <div style={{
        width: 56, height: 56, borderRadius: '50%', marginBottom: 16,
        border: `1px solid ${isDark ? 'rgba(255,255,255,0.16)' : COLORS.border}`,
        color: isDark ? 'rgba(255,255,255,0.7)' : COLORS.textSecondary,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}><EmptyGlyph icon={icon} /></div>
      {title && (
        <div style={{ fontSize: 16, fontWeight: 700, color: textColor, marginBottom: 6 }}>{title}</div>
      )}
      {description && (
        <div style={{ fontSize: 13, color: subColor, lineHeight: 1.6, maxWidth: 320 }}>{description}</div>
      )}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          style={{
            marginTop: 20, padding: '10px 24px',
            background: COLORS.primary, color: '#fff',
            border: 'none', borderRadius: 10,
            fontWeight: 700, fontSize: 13, cursor: 'pointer',
          }}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
