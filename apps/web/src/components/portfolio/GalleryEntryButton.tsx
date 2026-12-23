import React from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';

/** 공개 포트폴리오 왼쪽 아래 "전시장 들어가기" — 작가가 전시장을 열었을 때만 */
export default function GalleryEntryButton({ profileName }: { profileName: string }) {
  return (
    <>
      <style>{`
        .pg-entry { position: fixed; left: max(16px, env(safe-area-inset-left, 0px)); bottom: 24px; z-index: 40; }
        @media (max-width: 767px) { .pg-entry { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); } }
        .pg-entry a { transition: transform 0.15s ease; }
        .pg-entry a:hover { transform: translateY(-1px); }
        .pg-entry a:active { transform: scale(0.97); }
        @media (prefers-reduced-motion: reduce) { .pg-entry a { transition: none; } }
      `}</style>
      <div className="pg-entry">
        <Link to={`/portfolio/${encodeURIComponent(profileName)}/gallery`} reloadDocument
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 16px 0 12px', borderRadius: 999,
            background: COLORS.primary, color: COLORS.darkText, textDecoration: 'none', fontSize: 14, fontWeight: 700,
            boxShadow: '0 6px 18px rgba(0,0,0,0.18)',
          }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 5h18v11H3z" /><path d="M7 8.5h4v4H7zM14 8.5h3" /><path d="M3 16l-1 4M21 16l1 4" />
          </svg>
          전시장 들어가기
        </Link>
      </div>
    </>
  );
}
