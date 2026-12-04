import React, { useMemo } from 'react';
import { COLORS, MOOD_COLORS } from '../../constants/colors';
import { MoodSwatch } from '../photo/MoodTag';
import { authorGyeol } from '../../utils/gyeol';

/**
 * 작가의 결 — 결 카드 3장 (시안 A2, 2026-12-04)
 * 상위 결 3개를 각각 그 결의 대표 사진 1장과 함께 보여 준다. 결 있는 사진이 5장 미만이면 아무것도 그리지 않는다.
 *   photos    포트폴리오 응답의 사진 목록(공개 사진 전부)
 *   onPick    누르면 그 결 사진만 보기(템플릿의 분위기 필터와 연결). 없으면 카드는 보기 전용
 *   active    지금 고른 결(눌린 카드 표시)
 */
const THEMES = {
  light: { text: COLORS.text, sub: COLORS.textMuted, cardBg: COLORS.surface, border: COLORS.border, activeBorder: COLORS.text, thumbBg: COLORS.surfaceDim },
  dark: { text: '#E8E8E8', sub: 'rgba(255,255,255,0.5)', cardBg: '#141414', border: 'rgba(255,255,255,0.08)', activeBorder: '#F5F5F5', thumbBg: '#1E1E1E' },
};

export default function AuthorGyeol({ photos = [], onPick, active = '', theme = 'light', style }: {
  photos?: any[]; onPick?: (mood: string) => void; active?: string; theme?: 'light' | 'dark'; style?: React.CSSProperties;
}) {
  const cards = useMemo(() => authorGyeol(photos), [photos]);
  if (cards.length === 0) return null;
  const t = THEMES[theme];
  const total = cards.reduce((a, c) => a + c.count, 0) / (cards.reduce((a, c) => a + c.share, 0) || 1);

  return (
    <section aria-labelledby="author-gyeol-title" style={{ maxWidth: 680, margin: '0 auto', padding: '40px 20px 32px', ...style }}>
      <style>{`
        .gyeol-card { transition: border-color 0.15s ease; }
        .gyeol-card:focus-visible { outline: 2px solid ${t.activeBorder}; outline-offset: 2px; }
        .gyeol-card img { transition: transform 0.3s ease; }
        @media (hover: hover) { .gyeol-card[data-pick="1"]:hover img { transform: scale(1.03); } }
        @media (prefers-reduced-motion: reduce) { .gyeol-card img { transition: none; } }
      `}</style>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
        <h2 id="author-gyeol-title" style={{ fontSize: 15, fontWeight: 700, color: t.text, margin: 0 }}>이 작가의 결</h2>
        <span style={{ fontSize: 12, color: t.sub }}>사진 {Math.round(total)}장의 색 분위기</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))`, gap: 10 }}>
        {cards.map(c => {
          const md = MOOD_COLORS[c.mood];
          if (!md) return null;
          const isActive = active === c.mood;
          const body = (
            <>
              <div style={{ aspectRatio: '4 / 5', background: t.thumbBg, overflow: 'hidden', borderRadius: 10 }}>
                {c.photo && (
                  <img loading="lazy" decoding="async" src={c.photo.thumbnailUrl || c.photo.imageUrl} alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, minWidth: 0, padding: '0 2px' }}>
                <MoodSwatch color={md.dot} tone={theme} size={10} />
                <span style={{ fontSize: 13, fontWeight: 700, color: t.text, wordBreak: 'keep-all' }}>{md.label}</span>
              </div>
              <div style={{ fontSize: 12, color: t.sub, marginTop: 2, padding: '0 2px 2px', fontVariantNumeric: 'tabular-nums' }}>사진의 {Math.round(c.share * 100)}%</div>
            </>
          );
          const cardStyle: React.CSSProperties = {
            display: 'block', width: '100%', textAlign: 'left', padding: 6, borderRadius: 14,
            background: t.cardBg, border: `1.5px solid ${isActive ? t.activeBorder : t.border}`,
            font: 'inherit', color: 'inherit', minWidth: 0,
          };
          return onPick ? (
            <button key={c.mood} type="button" className="gyeol-card" data-pick="1" aria-pressed={isActive}
              aria-label={`${md.label} 결 ${Math.round(c.share * 100)}% — ${isActive ? '전체 사진 보기' : '이 결 사진만 보기'}`}
              onClick={() => onPick(isActive ? '' : c.mood)} style={{ ...cardStyle, cursor: 'pointer' }}>
              {body}
            </button>
          ) : (
            <div key={c.mood} className="gyeol-card" style={cardStyle}>{body}</div>
          );
        })}
      </div>
    </section>
  );
}
