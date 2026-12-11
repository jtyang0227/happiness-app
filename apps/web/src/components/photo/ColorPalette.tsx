import React, { useState } from 'react';
import { COLORS } from '../../constants/colors';

const shimmer: React.CSSProperties = {
  background: 'linear-gradient(90deg, #EBEBEB 25%, #F5F5F5 50%, #EBEBEB 75%)',
  backgroundSize: '200% 100%',
  animation: 'palette-shimmer 1.4s ease-in-out infinite',
};
const shimmerDark: React.CSSProperties = {
  background: 'linear-gradient(90deg, #141414 25%, #1E1E1E 50%, #141414 75%)',
  backgroundSize: '200% 100%',
  animation: 'palette-shimmer 1.4s ease-in-out infinite',
};

export default function ColorPalette({ colors = [], loading = false, theme = 'light', onColorCopy }: { colors?: any[]; loading?: boolean; theme?: string; onColorCopy?: (...args: any[]) => any }) {
  const [copied, setCopied] = useState(null);
  const dark = theme === 'dark';

  const handleCopy = async (hex) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopied(hex);
      onColorCopy?.(hex);
      setTimeout(() => setCopied(null), 2000);
    } catch {}
  };

  /* 2026-12-04 사용자 요청: 너비 전체를 채우던 44px 색 막대가 사진보다 눈에 띄어 한 줄짜리 작은 점으로 줄였다.
     색 코드는 점에 마우스를 올리면(title) 보이고, 누르면 복사 후 옆에 잠깐 표시한다. */
  const muted = dark ? 'rgba(255,255,255,0.55)' : COLORS.textMuted;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 24 }}>
      <style>{`@keyframes palette-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
        .cp-dot { transition: transform 0.15s ease; }
        .cp-dot:hover { transform: scale(1.15); }
        .cp-dot:focus-visible { outline: 2px solid ${dark ? '#fff' : COLORS.text}; outline-offset: 2px; }`}</style>
      <span style={{ fontSize: 12, fontWeight: 600, color: muted, flexShrink: 0 }}>대표 색상</span>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {loading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} style={{ width: 18, height: 18, borderRadius: '50%', ...(dark ? shimmerDark : shimmer) }} />
          ))
        ) : colors.length === 0 ? (
          <span style={{ fontSize: 12, color: muted }}>색상을 읽지 못했어요</span>
        ) : (
          colors.map((hex, i) => (
            <button
              key={`${hex}-${i}`}   // 같은 색이 여러 번 나올 수 있다
              type="button"
              className="cp-dot"
              title={hex.toUpperCase()}
              aria-label={`색상 ${hex.toUpperCase()} 복사`}
              onClick={() => handleCopy(hex)}
              style={{
                width: 18, height: 18, padding: 0, borderRadius: '50%', border: 'none', background: hex,
                boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.12)',   // 흰색·아주 밝은 색도 바탕과 구분되게
                cursor: 'pointer',
              }}
            />
          ))
        )}
      </div>
      {copied && (
        <span role="status" style={{ fontSize: 11, color: muted, fontVariantNumeric: 'tabular-nums' }}>{copied.toUpperCase()} 복사됨</span>
      )}
    </div>
  );
}
