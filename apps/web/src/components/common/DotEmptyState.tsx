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

      {/* ── CTA 버튼 — 포인트 컬러(검정) 강조 버전 ── */}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          onMouseEnter={() => setBtnHovered(true)}
          onMouseLeave={() => setBtnHovered(false)}
          style={{
            marginTop: 24,
            padding: '11px 26px',
            background: isDark
              ? (btnHovered ? '#f5f5f7' : '#ffffff')
              : (btnHovered ? '#1a1a1a' : '#0a0a0a'),
            color: isDark ? '#0a0a0a' : '#ffffff',
            border: 'none',
            borderRadius: 10,
            fontWeight: 800,
            fontSize: 13,
            letterSpacing: '-0.01em',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
            transform: btnHovered ? 'translateY(-1px)' : 'translateY(0)',
            boxShadow: isDark
              ? (btnHovered ? '0 8px 24px rgba(255,255,255,0.20)' : '0 4px 14px rgba(255,255,255,0.10)')
              : (btnHovered ? '0 8px 24px rgba(0,0,0,0.35)' : '0 4px 14px rgba(0,0,0,0.20)'),
          }}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
