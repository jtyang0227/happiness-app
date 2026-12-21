import React from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';

/** 공개 포트폴리오 왼쪽 아래 "픽셀 전시장" 입구 — 작가가 전시장을 열었을 때만 */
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
        <Link to={`/portfolio/${encodeURIComponent(profileName)}/gallery`}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 16px 0 12px', borderRadius: 999,
            background: COLORS.primary, color: '#FFFFFF', textDecoration: 'none', fontSize: 14, fontWeight: 700,
            boxShadow: '0 6px 18px rgba(0,0,0,0.18)',
          }}>
          <svg width="18" height="18" viewBox="0 0 9 9" aria-hidden="true" shapeRendering="crispEdges">
            <rect x="1" y="0" width="7" height="9" fill="#E8D9B0" />
            <rect x="2" y="1" width="5" height="8" fill="#6E2F2A" />
            <rect x="5" y="5" width="1" height="1" fill="#E8D9B0" />
          </svg>
          픽셀 전시장
        </Link>
      </div>
    </>
  );
}
