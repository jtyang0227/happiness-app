import React from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';

/**
 * 로그인 전 둘러보기 첫 화면 — "갈림길 표지판" (PLANNING_guest-explore-hero.md, 시안 B).
 * 2026-12-04 정리: 표지판 디자인만 남긴다 — 옆 안내 상자(문구·미리보기·버튼)를 빼고
 * 표지판 하나하나가 바로 그 길로 가는 링크가 된다. 숫자·미리보기 조회도 없앴다(빈 데이터일 때 어색함).
 */

const SIGNS = [
  { key: 'shoot', title: '찍으러 가기', sub: '같이 갈 사람 모으기', to: '/gatherings' },
  { key: 'hire', title: '찍어줄 사람 찾기', sub: '작업 보고 바로 문의', to: '/explore?tab=works' },
  { key: 'show', title: '내 사진 보여주기', sub: '1분이면 내 주소 완성', to: '/signup' },
];

const EASE_SPRING = 'cubic-bezier(.3,1.4,.5,1)';

export default function GuestSignpost() {
  return (
    <section aria-labelledby="guest-signpost-title" style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 16px 4px' }}>
      <style>{`
        .gs-top { display: none; }
        @media (max-width: 767px) { .gs-top { display: flex; } }
        .gs-sign { transition: transform .3s ${EASE_SPRING}, background .2s ease, color .2s ease; }
        .gs-sign:hover { background: ${COLORS.primary} !important; color: #FFFFFF !important; }
        .gs-sign:hover .gs-sub { color: #DDDDDD !important; }
        .gs-sign:focus-visible { outline: 3px solid ${COLORS.primary}; outline-offset: 3px; }
        @media (prefers-reduced-motion: reduce) { .gs-sign { transition: none; } }
      `}</style>

      <div className="gs-top" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, letterSpacing: '-0.3px' }}>Happiness</div>
        <Link to="/login" style={{
          minHeight: 36, padding: '0 14px', borderRadius: 999, background: COLORS.fill, color: COLORS.text,
          fontSize: 13, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
        }}>로그인</Link>
      </div>

      <div style={{ maxWidth: 440, margin: '0 auto' }}>
        <h1 id="guest-signpost-title" style={{
          margin: 0, fontSize: 'clamp(26px, 4vw, 34px)', fontWeight: 800, letterSpacing: '-0.7px', lineHeight: 1.3, color: COLORS.text,
        }}>사진 들고<br />어디로 갈까요?</h1>
        <p style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.6, color: COLORS.textSecondary }}>
          Happiness는 사진 찍는 사람을 위한 포트폴리오·출사 모임 앱이에요. 하고 싶은 쪽 표지판을 눌러 보세요.
        </p>

        <nav aria-label="시작하기" style={{ position: 'relative', marginTop: 18, height: 330 }}>
          <div aria-hidden="true" style={{
            position: 'absolute', left: '50%', top: 0, bottom: 0, width: 8, marginLeft: -4, borderRadius: 4, background: COLORS.primaryTonal,
          }} />
          {SIGNS.map((s, i) => {
            const first = i === 0;
            const right = i % 2 === 0;
            const tilt = right ? (first ? -4 : -1.5) : 1.5;
            return (
              <Link key={s.key} to={s.to} className="gs-sign"
                style={{
                  position: 'absolute', top: 10 + i * 108, height: 84, width: 'min(212px, calc(50% + 6px))', boxSizing: 'border-box',
                  display: 'flex', flexDirection: 'column', justifyContent: 'center', textDecoration: 'none',
                  ...(right
                    ? { left: '50%', marginLeft: -6, padding: '12px 34px 12px 16px', textAlign: 'left' as const,
                        clipPath: 'polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%)' }
                    : { right: '50%', marginRight: -6, padding: '12px 16px 12px 34px', textAlign: 'right' as const,
                        clipPath: 'polygon(12% 0, 100% 0, 100% 100%, 12% 100%, 0 50%)' }),
                  background: first ? COLORS.primary : '#F0F0F0', color: first ? '#FFFFFF' : COLORS.text,
                  transform: `rotate(${tilt}deg)`,
                }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>{s.title}</span>
                <span className="gs-sub" style={{ display: 'block', fontSize: 12, marginTop: 3, color: first ? '#DDDDDD' : COLORS.textSecondary, lineHeight: 1.35, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.sub}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
