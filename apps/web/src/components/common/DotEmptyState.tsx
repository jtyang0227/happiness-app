import React, { useState } from 'react';
import { COLORS } from '../../constants/colors';
import EmptyGlyph from './EmptyGlyph';


/* ─────────────────────────────────────────────────────── */
/**
 * DotEmptyState — 빈 상태 (2026-11-29 Cosmos 3차: 레코드 도트 그래픽 → 얇은 원 + 선 아이콘)
 * 이름은 호출부가 많아 그대로 둔다.
 *
 * Props:
 *   icon        {string}   예전 이모지 값 또는 EmptyGlyph 이름 — 선 아이콘으로 바뀌어 그려진다
 *   title, description, actionLabel, onAction
 *   theme       {'dark'|'light'}  배경 테마 (기본: 'dark')
 *   style       {object?}  추가 컨테이너 스타일
 */
export default function DotEmptyState({
  icon = '✦',
  title,
  description,
  actionLabel,
  onAction,
  theme = 'dark',
  style: extraStyle,
}: { icon?: string; title?: any; description?: any; actionLabel?: any; onAction?: (...args: any[]) => any; theme?: string; style?: React.CSSProperties }) {
  const [btnHovered, setBtnHovered] = useState(false);
  const isDark = theme === 'dark';

  const ringColor = isDark ? 'rgba(255,255,255,0.16)' : COLORS.border;
  const glyphColor = isDark ? 'rgba(255,255,255,0.7)' : COLORS.textSecondary;
  const titleColor = isDark ? 'rgba(255,255,255,0.92)' : COLORS.text;
  const descColor  = isDark ? 'rgba(255,255,255,0.48)' : COLORS.textMuted;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '48px 24px',
        textAlign: 'center',
        minHeight: 240,
        ...extraStyle,
      }}
    >
      <div style={{
        width: 56, height: 56, borderRadius: '50%', marginBottom: 18,
        border: `1px solid ${ringColor}`, color: glyphColor,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <EmptyGlyph icon={icon} size={24} />
      </div>

      {/* ── 텍스트 ── */}
      {title && (
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: titleColor,
            marginBottom: description ? 8 : 0,
            letterSpacing: '-0.01em',
          }}
        >
          {title}
        </div>
      )}

      {description && (
        <div
          style={{
            fontSize: 13,
            color: descColor,
            lineHeight: 1.65,
            maxWidth: 280,
            margin: '0 auto',
          }}
        >
          {description}
        </div>
      )}

      {/* ── CTA 버튼 — 다른 화면의 주 버튼과 같은 Toss 블루(예전 검정 버튼은 이 컴포넌트에만 있어 튀었다) ── */}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          onMouseEnter={() => setBtnHovered(true)}
          onMouseLeave={() => setBtnHovered(false)}
          style={{
            marginTop: 24,
            minHeight: 44,
            padding: '0 24px',
            background: isDark
              ? (btnHovered ? COLORS.fill : '#ffffff')
              : (btnHovered ? COLORS.primaryDark : COLORS.primary),
            color: isDark ? '#0a0a0a' : '#ffffff',
            border: 'none',
            borderRadius: 10,
            fontWeight: 700,
            fontSize: 14,
            cursor: 'pointer',
            transition: 'background 0.15s ease',
          }}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
