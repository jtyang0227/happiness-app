import React from 'react';
import { COLORS } from '../../constants/colors';

// ⑦ 성공 체크 — 원이 그려지고 체크가 이어 그려지는 완료 표시. 완료 화면·카드 맨 위에 둔다.
export function CheckMark({ size = 48, color = COLORS.successText }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle className="ui-check-circle" cx="12" cy="12" r="10" />
      <path className="ui-check-mark" d="M7.5 12.5l3 3 6-6.5" />
    </svg>
  );
}

// 완료 안내 카드 — role=status라 화면 읽기 프로그램이 문구를 읽는다.
export default function SuccessCheck({ title, children, style }: { title: React.ReactNode; children?: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div role="status" className="ui-success" style={{
      display: 'flex', gap: 12, alignItems: 'flex-start', background: COLORS.successTonal, borderRadius: 14,
      padding: '14px 16px', color: COLORS.text, textAlign: 'left', ...style,
    }}>
      <span style={{ flexShrink: 0, marginTop: 1 }}><CheckMark size={24} /></span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.45 }}>{title}</div>
        {children && <div style={{ fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.6, marginTop: 2 }}>{children}</div>}
      </div>
    </div>
  );
}
