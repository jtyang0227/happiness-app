import React from 'react';
import { GENRE_LIST, COLORS } from '../../constants/colors';

export default function GenreTabBar({ selected, onChange, showAll = true, counts, genres, theme = 'light' }: { selected?: any; onChange?: (...args: any[]) => any; showAll?: boolean; counts?: any; genres?: any; theme?: string }) {
  const filteredList = genres ? GENRE_LIST.filter(g => genres.includes(g.code)) : GENRE_LIST;
  const tabs = showAll
    ? [{ code: '', emoji: '✦', label: '전체' }, ...filteredList]
    : filteredList;

  const isDark = theme === 'dark';

  if (isDark) {
    // Cosmos 언더라인 스타일 (다크 테마)
    return (
      <div style={{ position: 'relative' }}>
        <div style={{
          display: 'flex', overflowX: 'auto',
          scrollbarWidth: 'none', msOverflowStyle: 'none',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}>
          {tabs.map(tab => {
            const isSelected = selected === tab.code;
            return (
              <button
                key={tab.code}
                onClick={() => onChange(tab.code)}
                style={{
                  position: 'relative',
                  padding: '10px 0',
                  marginRight: 28,
                  background: 'none',
                  border: 'none',
                  borderBottom: isSelected ? '2px solid #ffffff' : '2px solid transparent',
                  marginBottom: -1,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  fontSize: 14,
                  fontWeight: isSelected ? 700 : 400,
                  color: isSelected ? '#ffffff' : 'rgba(255,255,255,0.45)',
                  transition: 'color 0.15s, border-color 0.15s',
                  flexShrink: 0,
                }}
                onMouseEnter={e => { if (!isSelected) e.currentTarget.style.color = 'rgba(255,255,255,0.75)'; }}
                onMouseLeave={e => { if (!isSelected) e.currentTarget.style.color = 'rgba(255,255,255,0.45)'; }}
              >
                {tab.label}
                {counts && counts[tab.code] != null && (
                  <span style={{
                    marginLeft: 5,
                    fontSize: 11,
                    color: isSelected ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.3)',
                  }}>
                    {counts[tab.code]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 라이트 테마 — Toss 플랫 칩(이모지·빛 그림자 없이 글자만, 선택은 primary 채움)
  return (
    <div style={{
      display: 'flex', gap: 6, overflowX: 'auto',
      padding: '4px 0 8px',
      scrollbarWidth: 'none', msOverflowStyle: 'none',
      WebkitMaskImage: 'linear-gradient(to right, #000 calc(100% - 28px), transparent)',
      maskImage: 'linear-gradient(to right, #000 calc(100% - 28px), transparent)',
    }}>
      {tabs.map(tab => {
        const isSelected = selected === tab.code;
        return (
          <button
            key={tab.code}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(tab.code)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              minHeight: 34, padding: '0 14px', borderRadius: 999, cursor: 'pointer',
              whiteSpace: 'nowrap', fontSize: 13, fontWeight: isSelected ? 700 : 500, fontFamily: 'inherit',
              border: 'none',
              background: isSelected ? COLORS.primary : COLORS.surface,
              color: isSelected ? COLORS.surface : COLORS.textSecondary,
              transition: 'background 0.15s ease, color 0.15s ease',
              flexShrink: 0,
            }}
          >
            {tab.label}
            {counts && counts[tab.code] != null && (
              <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>
                {counts[tab.code]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
