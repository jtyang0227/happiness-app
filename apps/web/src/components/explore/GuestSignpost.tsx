import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import { photoApi, seriesApi } from '../../services/api';
import { gatheringApi } from '../../services/gatheringApi';

/**
 * 로그인 전 둘러보기 첫 화면 — "갈림길 표지판" (PLANNING_guest-explore-hero.md, 시안 B).
 * 처음 온 사람에게 할 수 있는 세 갈래(출사 모임 · 작가 찾기 · 포트폴리오 만들기)를 표지판으로 보여 준다.
 * 숫자·미리보기는 이미 공개된 API만 쓴다. 실패하면 숫자 없는 문장과 사진 없는 카드로 남는다.
 */

type Sign = {
  key: string;
  title: string;
  sub: string;
  kicker: string;
  cta: string;
  to: string;
  photos: string[];
};

const EASE_SPRING = 'cubic-bezier(.3,1.4,.5,1)';

export default function GuestSignpost() {
  const [sel, setSel] = useState(0);
  const [gather, setGather] = useState<{ count: number; photos: string[] }>({ count: 0, photos: [] });
  const [works, setWorks] = useState<{ count: number; more: boolean; photos: string[] }>({ count: 0, more: false, photos: [] });
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    gatheringApi.list({ status: 'RECRUITING', page: 0, size: 6 }).then((res) => {
      if (!alive) return;
      const items = res?.content || res?.data?.content || [];
      const total = Number(res?.totalElements ?? res?.data?.totalElements ?? items.length) || 0;
      setGather({ count: total, photos: items.map((g) => g.thumbnailUrl).filter(Boolean).slice(0, 3) });
    }).catch(() => {});
    seriesApi.discover({ page: 0, size: 24 }).then((res) => {
      if (!alive) return;
      const list = res?.data ?? [];
      const accepting = list.filter((w) => w.acceptingBookings);
      const members = new Set(accepting.map((w) => w.memberId));
      const pool = accepting.length > 0 ? accepting : list;
      setWorks({
        count: members.size,
        more: Boolean(res?.hasNext),
        photos: pool.map((w) => w.coverImageUrl).filter(Boolean).slice(0, 3),
      });
    }).catch(() => {});
    photoApi.search({ page: 0, size: 3 }).then((res) => {
      if (!alive) return;
      setRecent((res?.data ?? []).map((p) => p.thumbnailUrl || p.imageUrl).filter(Boolean).slice(0, 3));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const signs: Sign[] = [
    {
      key: 'shoot', title: '찍으러 가기',
      sub: gather.count > 0 ? `모집 중 모임 ${gather.count}개` : '같이 갈 사람 모으기',
      kicker: '함께 찍으러 갈 출사 모임', cta: '출사 모임 보기', to: '/gatherings',
      photos: gather.photos.length > 0 ? gather.photos : recent,
    },
    {
      key: 'hire', title: '찍어줄 사람 찾기',
      sub: works.count > 0 ? `예약 받는 작가 ${works.count}명${works.more ? '+' : ''}` : '작업 보고 바로 문의',
      kicker: '지금 예약 받는 작가의 작업', cta: '작가 둘러보기', to: '/explore?tab=works',
      photos: works.photos,
    },
    {
      key: 'show', title: '내 사진 보여주기',
      sub: '1분이면 내 주소 완성',
      kicker: '사진을 올리면 이렇게 보여요', cta: '포트폴리오 만들기', to: '/signup',
      photos: recent,
    },
  ];
  const cur = signs[sel];

  return (
    <section aria-labelledby="guest-signpost-title" style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 16px 4px' }}>
      <style>{`
        .gs-top { display: none; }
        @media (max-width: 767px) { .gs-top { display: flex; } }
        .gs-layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; align-items: center; }
        @media (min-width: 768px) { .gs-layout { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 40px; padding-top: 12px; } }
        .gs-sign { transition: transform .3s ${EASE_SPRING}, background .2s ease, color .2s ease; }
        .gs-sign:focus-visible { outline: 3px solid ${COLORS.primary}; outline-offset: 3px; }
        .gs-cta:hover { background: ${COLORS.primaryDark}; }
        .gs-cta:focus-visible { outline: 3px solid ${COLORS.primary}; outline-offset: 3px; }
        @keyframes gsFan { from { opacity: 0; transform: translateY(10px); } }
        .gs-fan { animation: gsFan .35s ease both; }
        @media (prefers-reduced-motion: reduce) { .gs-sign { transition: none; } .gs-fan { animation: none; } }
      `}</style>

      <div className="gs-top" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, letterSpacing: '-0.3px' }}>Happiness</div>
        <Link to="/login" style={{
          minHeight: 36, padding: '0 14px', borderRadius: 999, background: COLORS.fill, color: COLORS.text,
          fontSize: 13, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
        }}>로그인</Link>
      </div>

      <div className="gs-layout">
        <div>
          <h1 id="guest-signpost-title" style={{
            margin: 0, fontSize: 'clamp(26px, 4vw, 34px)', fontWeight: 800, letterSpacing: '-0.7px', lineHeight: 1.3, color: COLORS.text,
          }}>사진 들고<br />어디로 갈까요?</h1>

          <div style={{ position: 'relative', marginTop: 18, height: 330, maxWidth: 440 }}>
            <div aria-hidden="true" style={{
              position: 'absolute', left: '50%', top: 0, bottom: 0, width: 8, marginLeft: -4, borderRadius: 4, background: COLORS.primaryTonal,
            }} />
            {signs.map((s, i) => {
              const on = i === sel;
              const right = i % 2 === 0;
              const tilt = right ? (on ? -4 : -1.5) : (on ? 4 : 1.5);
              const shift = on ? (right ? 6 : -6) : 0;
              return (
                <button key={s.key} type="button" className="gs-sign" aria-pressed={on} onClick={() => setSel(i)}
                  style={{
                    position: 'absolute', top: 10 + i * 108, height: 84, width: 'min(212px, calc(50% + 6px))', boxSizing: 'border-box',
                    ...(right
                      ? { left: '50%', marginLeft: -6, padding: '12px 34px 12px 16px', textAlign: 'left' as const,
                          clipPath: 'polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%)' }
                      : { right: '50%', marginRight: -6, padding: '12px 16px 12px 34px', textAlign: 'right' as const,
                          clipPath: 'polygon(12% 0, 100% 0, 100% 100%, 12% 100%, 0 50%)' }),
                    border: 'none', cursor: 'pointer',
                    background: on ? COLORS.primary : '#F0F0F0', color: on ? '#FFFFFF' : COLORS.text,
                    transform: `rotate(${tilt}deg) translateX(${shift}px)`,
                  }}>
                  <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>{s.title}</span>
                  <span style={{ display: 'block', fontSize: 12, marginTop: 3, color: on ? '#DDDDDD' : COLORS.textSecondary, lineHeight: 1.35, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.sub}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ padding: 14, borderRadius: 18, background: COLORS.fill }}>
          <div style={{ fontSize: 12, color: COLORS.textSecondary }}>{cur.kicker}</div>
          {cur.photos.length > 0 && (
            <div key={cur.key} style={{ marginTop: 10, display: 'flex', gap: 6 }}>
              {cur.photos.map((src, i) => (
                <div key={src + i} className="gs-fan" style={{ flex: '0 1 calc((100% - 12px) / 3)', minWidth: 0, animationDelay: `${i * 50}ms` }}>
                  <img src={src} alt="" loading="lazy" style={{
                    display: 'block', width: '100%', height: 'clamp(88px, 14vw, 150px)', objectFit: 'cover', borderRadius: 10,
                    background: COLORS.primaryTonal, transform: `rotate(${[-3, 0, 3][i]}deg)`,
                  }} />
                </div>
              ))}
            </div>
          )}
          <Link to={cur.to} className="gs-cta" style={{
            marginTop: 12, minHeight: 48, borderRadius: 12, background: COLORS.primary, color: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', fontSize: 15, fontWeight: 700,
          }}>{cur.cta} →</Link>
        </div>
      </div>
    </section>
  );
}
