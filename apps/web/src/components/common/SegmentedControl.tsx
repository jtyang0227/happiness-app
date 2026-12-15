import React, { useRef } from 'react';
import { COLORS } from '../../constants/colors';

// ③ 세그먼트 컨트롤 — 2~5개 중 하나. 흰 선택 칸이 미끄러져 이동한다.
// 라디오 묶음과 같게 동작: ←/→로 옮기며 바로 고름, Tab은 선택된 칸 하나에만 멈춘다.
export type SegmentOption<T extends string> = { value: T; label: React.ReactNode; sub?: React.ReactNode; disabled?: boolean };

export default function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel, size = 'md', style }: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  style?: React.CSSProperties;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const n = options.length;
  const idx = Math.max(0, options.findIndex(o => o.value === value));
  const h = size === 'sm' ? 34 : 42;

  const move = (from: number, dir: number) => {
    for (let k = 1; k <= n; k += 1) {
      const j = (from + dir * k + n) % n;
      if (!options[j].disabled) {
        onChange(options[j].value);
        refs.current[j]?.focus();
        return;
      }
    }
  };

  return (
    <div role="radiogroup" aria-label={ariaLabel} style={{
      position: 'relative', display: 'flex', background: COLORS.fill, borderRadius: 12, padding: 3, ...style,
    }}>
      <span aria-hidden="true" className="ui-seg-thumb" style={{
        position: 'absolute', top: 3, bottom: 3, left: 3, width: `calc((100% - 6px) / ${n})`,
        transform: `translateX(${idx * 100}%)`, background: COLORS.surface, borderRadius: 9,
        boxShadow: '0 1px 3px rgba(0,0,0,0.10)',
      }} />
      {options.map((o, i) => {
        const on = i === idx;
        return (
          <button
            key={o.value}
            ref={el => { refs.current[i] = el; }}
            type="button" role="radio" aria-checked={on} disabled={o.disabled}
            tabIndex={on ? 0 : -1}
            className="ui-seg-btn"
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i, 1); }
              if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i, -1); }
            }}
            style={{
              position: 'relative', flex: 1, minWidth: 0, minHeight: h, padding: o.sub ? '6px 6px' : '0 6px',
              border: 'none', background: 'transparent', borderRadius: 9, cursor: o.disabled ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit', fontSize: size === 'sm' ? 13 : 14, fontWeight: on ? 700 : 500,
              color: on ? COLORS.text : COLORS.textSecondary, opacity: o.disabled ? 0.4 : 1,
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1,
              transition: 'color 0.15s ease',
            }}
          >
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{o.label}</span>
            {o.sub && <span style={{ fontSize: 11, fontWeight: 500, color: COLORS.textSecondary }}>{o.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}
