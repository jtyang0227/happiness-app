import React from 'react';
import { COLORS, MOOD_COLORS } from '../../constants/colors';

/**
 * MoodTag — 사진 색 분위기 표시 (Cosmos 모노크롬, 2026-11-29 3차)
 * 둥근 점 대신 작은 네모 색 견본 + 중립 글자. 색 정보는 견본에만 남기고 글자는 본문 색을 따른다.
 *   mood   MOOD_COLORS 키(WARM…) 또는 MOOD_COLORS 값 객체
 *   tone   'light' | 'dark' (어두운 배경 위)
 *   size   글자 크기 (기본 12)
 */
export function MoodSwatch({ color, size = 9, tone = 'light' }: { color: string; size?: number; tone?: 'light' | 'dark' }) {
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: 2, flexShrink: 0, display: 'inline-block',
      background: color,
      boxShadow: `inset 0 0 0 1px ${tone === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.08)'}`,
    }} />
  );
}

export default function MoodTag({ mood, tone = 'light', size = 12, style }: { mood: any; tone?: 'light' | 'dark'; size?: number; style?: React.CSSProperties }) {
  const m: any = typeof mood === 'string' ? MOOD_COLORS[mood] : mood;
  if (!m) return null;
  return (
    <span aria-label={`분위기: ${m.label}`} style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      fontSize: size, fontWeight: 500, lineHeight: 1.2,
      color: tone === 'dark' ? 'rgba(255,255,255,0.72)' : COLORS.textSecondary,
      ...style,
    }}>
      <MoodSwatch color={m.dot} size={Math.round(size * 0.75)} tone={tone} />
      {m.label}
    </span>
  );
}
