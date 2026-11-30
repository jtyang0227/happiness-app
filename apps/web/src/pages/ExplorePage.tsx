import React, { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { COLORS } from '../constants/colors';
import WorkDiscovery from '../components/discover/WorkDiscovery';
import PhotoBrowser from '../components/explore/PhotoBrowser';
import SpotDiscovery from '../components/spot/SpotDiscovery';

/**
 * 탐색 (/explore, 공개) — 사진 | 작업.
 * 사진 탭은 예전 갤러리(/)·목록(/list)·탐색 사진을 합친 PhotoBrowser(PLANNING_nav-consolidation.md 2.1),
 * 작업 탭은 작가를 가로질러 작업 노트를 둘러본다(PLANNING_work-discovery.md). ?tab=works로 공유 가능.
 * 스팟 탭(?tab=spots)은 출사 장소 지도·목록(ANALYSIS_chulsa-app-public-features.md P0).
 */
const TABS = [
  { key: 'photos', label: '사진' },
  { key: 'works',  label: '작업' },
  { key: 'spots',  label: '스팟' },
];

function TabSegment({ value, onChange }: { value?: any; onChange?: (...args: any[]) => any }) {
  return (
    <div role="tablist" aria-label="둘러볼 대상" style={{
      display: 'inline-flex', padding: 4, borderRadius: 12, background: COLORS.fill,
    }}>
      {TABS.map(t => {
        const active = value === t.key;
        return (
          <button key={t.key} type="button" role="tab" aria-selected={active}
            className="explore-tab" onClick={() => onChange(t.key)}
            style={{
              minWidth: 72, height: 36, padding: '0 18px', borderRadius: 9, border: 'none', cursor: 'pointer',
              fontSize: 14, fontWeight: active ? 700 : 500,
              background: active ? COLORS.surface : 'transparent',
              color: active ? COLORS.text : COLORS.textMuted,
              boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            }}>
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 비로그인 모바일 첫 화면엔 상단 헤더가 없어(메뉴는 하단 알약뿐) 무슨 서비스인지, 어떻게 시작하는지 알 수 없었다.
 * 767px 이하·비로그인일 때만 한 줄 소개 + 시작하기를 둔다. 데스크탑은 상단 헤더에 로고·로그인이 있어 숨긴다.
 */
function GuestIntro() {
  return (
    <div className="explore-guest-intro" style={{
      maxWidth: 1200, margin: '0 auto', padding: '16px 16px 0',
      alignItems: 'center', justifyContent: 'space-between', gap: 12,
    }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, letterSpacing: '-0.3px' }}>Happiness</div>
        <div style={{ fontSize: 13, color: COLORS.textMuted, marginTop: 2 }}>사진작가의 작업을 둘러보고 촬영을 문의하세요</div>
      </div>
      <Link to="/signup" style={{
        flexShrink: 0, minHeight: 36, padding: '0 14px', borderRadius: 10, background: COLORS.primaryLight,
        color: COLORS.primary, fontSize: 13, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
      }}>내 포트폴리오 만들기</Link>
    </div>
  );
}

export default function ExplorePage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab = rawTab === 'works' || rawTab === 'spots' ? rawTab : 'photos';

  const handleTabChange = useCallback((next) => {
    const newParams = new URLSearchParams(searchParams);
    if (next === 'photos') newParams.delete('tab'); else newParams.set('tab', next);
    setSearchParams(newParams, { replace: true });
  }, [searchParams, setSearchParams]);

  return (
    <div style={{ minHeight: '100vh', background: '#ffffff' }}>
      <style>{`
        .explore-tab { transition: background 0.15s ease, color 0.15s ease; }
        .explore-tab:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .explore-guest-intro { display: none; }
        @media (max-width: 767px) { .explore-guest-intro { display: flex; } }
      `}</style>
      {!user && <GuestIntro />}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px 12px' }}>
        <TabSegment value={tab} onChange={handleTabChange} />
      </div>
      {tab === 'works' ? (
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '8px 20px 28px' }}>
          <WorkDiscovery />
        </div>
      ) : tab === 'spots' ? (
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '8px 16px 28px' }}>
          <SpotDiscovery />
        </div>
      ) : (
        <PhotoBrowser />
      )}
    </div>
  );
}
