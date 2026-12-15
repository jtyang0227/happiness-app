import React, { useEffect, useState } from 'react';
import { COLORS } from '../../constants/colors';

// ④ 스테퍼 — − 숫자 + . 가운데 칸은 직접 적을 수도 있다(큰 값을 누르기만으로 맞추기 힘들어서).
// id를 주면 바깥 <label htmlFor>가 이름이 되고, 없으면 ariaLabel이 이름이다. 값은 문자열로 주고받는다 — 폼들이 숫자 칸을 문자열 상태로 들고 있고, 빈 값('')도 의미가 있다(최소 인원 없음).
export default function Stepper({ id, value, onChange, min = 0, max = 999, step = 1, unit, ariaLabel, allowEmpty = false, invalid, describedBy, style }: {
  id?: string;
  value: string | number;
  onChange: (v: string) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  ariaLabel: string;
  allowEmpty?: boolean;
  invalid?: boolean;
  describedBy?: string;
  style?: React.CSSProperties;
}) {
  const raw = value === null || value === undefined ? '' : String(value);
  const [text, setText] = useState(raw);
  useEffect(() => { setText(raw); }, [raw]);
  const num = parseInt(raw, 10);
  const has = Number.isFinite(num);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  const bump = (d: number) => {
    // 비울 수 있는 칸(예: 최소 인원 없음)은 최솟값에서 한 번 더 줄이면 비운다
    if (d < 0 && allowEmpty && has && num <= min) { onChange(''); return; }
    onChange(String(clamp((has ? num : min - step) + d)));
  };
  const commit = (t: string) => {
    const digits = t.replace(/[^0-9]/g, '');
    if (digits === '') { onChange(allowEmpty ? '' : String(min)); setText(allowEmpty ? '' : String(min)); return; }
    const v = String(clamp(parseInt(digits, 10)));
    onChange(v); setText(v);
  };

  const btn: React.CSSProperties = {
    width: 44, height: 44, border: 'none', background: COLORS.surface, color: COLORS.text,
    fontSize: 20, lineHeight: 1, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0,
  };
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', border: `1px solid ${invalid ? COLORS.dangerText : COLORS.border}`,
      borderRadius: 12, overflow: 'hidden', background: COLORS.surface, ...style,
    }}>
      <button type="button" className="ui-step-btn" aria-label={`${ariaLabel} 줄이기`} style={btn}
        disabled={!has || (num <= min && !allowEmpty)} onClick={() => bump(-step)}>−</button>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 2, minWidth: 64, padding: '0 4px' }}>
        <input
          id={id} type="text" inputMode="numeric" aria-label={id ? undefined : ariaLabel} aria-invalid={invalid || undefined} aria-describedby={describedBy}
          value={text} placeholder={allowEmpty ? '—' : undefined}
          onChange={e => setText(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
          onBlur={e => commit(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); commit((e.target as HTMLInputElement).value); }
            if (e.key === 'ArrowUp') { e.preventDefault(); bump(step); }
            if (e.key === 'ArrowDown') { e.preventDefault(); bump(-step); }
          }}
          style={{
            width: `${Math.max(2, text.length || 1) + 0.5}ch`, border: 'none', outline: 'none', background: 'transparent',
            textAlign: 'center', fontSize: 16, fontWeight: 700, color: COLORS.text, padding: 0, fontFamily: 'inherit',
            fontVariantNumeric: 'tabular-nums',
          }}
        />
        {unit && <span aria-hidden="true" style={{ fontSize: 14, color: COLORS.textSecondary }}>{unit}</span>}
      </div>
      <button type="button" className="ui-step-btn" aria-label={`${ariaLabel} 늘리기`} style={btn}
        disabled={has && num >= max} onClick={() => bump(step)}>+</button>
    </div>
  );
}
