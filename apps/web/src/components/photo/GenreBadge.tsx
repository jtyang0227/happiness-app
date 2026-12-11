import React from 'react';
import { useNavigate } from 'react-router-dom';
import { GENRE_META, COLORS } from '../../constants/colors';

export default function GenreBadge({ genre, size = 'md', onClick }: { genre?: any; size?: string; onClick?: (...args: any[]) => any }) {
  const navigate = useNavigate();
  if (!genre || !GENRE_META[genre]) return null;
  const { label } = GENRE_META[genre];
  const sm = size === 'sm';
  const handleClick = () => {
    if (onClick) { onClick(genre); return; }
    navigate(`/explore?genre=${genre}`);
  };
  return (
    // 모노크롬 칩(장르마다 다른 색 글자는 Cosmos 규칙과 어긋났다) + 키보드로도 누를 수 있게 button
    <button
      type="button"
      onClick={handleClick}
      aria-label={`${label} 장르 사진 보기`}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: sm ? 3 : 4,
        padding: sm ? '2px 7px' : '3px 10px',
        borderRadius: 12,
        background: COLORS.fill,
        color: COLORS.text,
        fontSize: sm ? 11 : 12,
        fontWeight: 600,
        border: `1px solid ${COLORS.border}`,
        letterSpacing: '0.01em',
        cursor: 'pointer',
        fontFamily: 'inherit',
      }}>
      {label}
    </button>
  );
}

export function SubGenreBadges({ subGenres, size = 'sm' }: { subGenres?: any; size?: string }) {
  if (!subGenres) return null;
  let codes;
  try { codes = JSON.parse(subGenres); } catch { return null; }
  if (!Array.isArray(codes) || codes.length === 0) return null;
  return (
    <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
      {codes.map(code => (
        <GenreBadge key={code} genre={code} size={size} />
      ))}
    </span>
  );
}
