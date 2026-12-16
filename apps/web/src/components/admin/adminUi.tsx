/** 앱 /admin 관리 화면 공통 — 카드·표 칸·날짜·쪽 이동. 색은 COLORS 토큰만. */
import React from 'react';
import { COLORS } from '../../constants/colors';

export const card: React.CSSProperties = { background: '#fff', borderRadius: 12, border: `1px solid ${COLORS.border}`, padding: '14px 16px' };
export const th: React.CSSProperties = { padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: COLORS.textMuted, whiteSpace: 'nowrap' };
export const td: React.CSSProperties = { padding: '11px 14px', fontSize: 12, color: COLORS.textSecondary, verticalAlign: 'top' };
export const tableWrap: React.CSSProperties = { background: '#fff', borderRadius: 12, border: `1px solid ${COLORS.border}`, overflowX: 'auto' };
export const input: React.CSSProperties = {
  padding: '9px 12px', borderRadius: 8, border: `1px solid ${COLORS.border}`, fontSize: 13, color: COLORS.text, background: '#fff',
};

export function fmt(dt?: string | null) {
  if (!dt) return '-';
  return String(dt).replace('T', ' ').slice(0, 16);
}

export function PageHead({ title, desc }: { title: string; desc?: string }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <h1 style={{ fontSize: 20, fontWeight: 800, color: COLORS.text, marginBottom: 4 }}>{title}</h1>
      {desc && <p style={{ fontSize: 13, color: COLORS.textMuted }}>{desc}</p>}
    </div>
  );
}

export function SmallButton({ children, onClick, danger, disabled, type = 'button' }: {
  children: React.ReactNode; onClick?: () => void; danger?: boolean; disabled?: boolean; type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: disabled ? 'default' : 'pointer',
        border: `1px solid ${danger ? COLORS.dangerText : COLORS.border}`,
        background: '#fff', color: danger ? COLORS.dangerText : COLORS.text, opacity: disabled ? 0.5 : 1, whiteSpace: 'nowrap',
      }}
    >{children}</button>
  );
}

export function Pager({ page, total, size, onChange }: { page: number; total: number; size: number; onChange: (p: number) => void }) {
  const last = Math.max(0, Math.ceil((total || 0) / size) - 1);
  if (last === 0) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 14 }}>
      <SmallButton onClick={() => onChange(page - 1)} disabled={page <= 0}>이전</SmallButton>
      <span style={{ fontSize: 12, color: COLORS.textMuted }}>{page + 1} / {last + 1}</span>
      <SmallButton onClick={() => onChange(page + 1)} disabled={page >= last}>다음</SmallButton>
    </div>
  );
}

export function StateRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return <tr><td colSpan={colSpan} style={{ ...td, textAlign: 'center', padding: '28px 14px', color: COLORS.textMuted }}>{children}</td></tr>;
}
