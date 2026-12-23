import React, { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { COLORS } from '../constants/colors';
import WorkDiscovery from '../components/discover/WorkDiscovery';
import PhotoBrowser from '../components/explore/PhotoBrowser';
import ExhibitionWall from '../components/explore/ExhibitionWall';
import GuestInvite from '../components/explore/GuestInvite';
import GuestTopBar from '../components/explore/GuestTopBar';
import HomeNow from '../components/explore/HomeNow';
import HomePhotoWall from '../components/explore/HomePhotoWall';
import FirstSteps from '../components/explore/FirstSteps';
import InstallBanner from '../components/common/InstallBanner';

/**
 * 탐색 (/explore, 공개) — 사진 | 작업.
 * 사진 탭은 예전 갤러리(/)·목록(/list)·탐색 사진을 합친 PhotoBrowser(PLANNING_nav-consolidation.md 2.1),
 * 작업 탭은 작가를 가로질러 작업 노트를 둘러본다(PLANNING_work-discovery.md). ?tab=works로 공유 가능.
 */
const TABS = [
  { key: 'photos', label: '사진' },
  { key: 'works',  label: '작업' },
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

export default function ExplorePage() {
  const { user } = useAuth();
  const [firstStepsVisible, setFirstStepsVisible] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab = rawTab === 'works' ? rawTab : 'photos';
  // 메인은 컨셉 하나만 — 사진·작업 목록은 주소로 들어왔을 때만(?tab=, ?genre=, ?mood=) 보여 준다 (2026-12-04 사용자 요청)
  const inviteParam = searchParams.get('invite');
  const listMode = rawTab === 'works' || rawTab === 'photos' || searchParams.has('genre') || searchParams.has('mood');
  const guestView = !listMode && (!user || !!inviteParam);

  const handleTabChange = useCallback((next) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set('tab', next);
    setSearchParams(newParams, { replace: true });
  }, [searchParams, setSearchParams]);

  return (
    <div style={{ minHeight: 'var(--app-vh)', background: '#ffffff' }}>
      <style>{`
        .explore-tab { transition: background 0.15s ease, color 0.15s ease; }
        .explore-tab:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .explore-more:hover { color: ${COLORS.text} !important; }
        .explore-more:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
      `}</style>
      {guestView && <GuestTopBar />}
      {/* 맨 위는 전시장 — 로그인 없이 본다(주소로 들어오면 전시 모드 ShowPage가 먼저). 초대장 링크로 온 사람에게는 초대장이 먼저다 (2026-12-23 사용자 요청) */}
      {!listMode && !inviteParam && <ExhibitionWall />}
      {/* 로그인 전 = 출사 초대장 만들기. 공유받은 초대장 링크(?invite=)는 로그인해도 그 초대장을 보여 준다.
          설치 안내는 초대장 화면에선 아래로 — 맨 위에 있으면 휴대폰 첫 화면에서 '모임 열기' 버튼을 밀어낸다 */}
      {!listMode && !guestView && (
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '12px 16px 0' }}><InstallBanner /></div>
      )}
      {guestView && <GuestInvite initial={inviteParam} pinned={!!inviteParam} />}
      {guestView && (
        <div style={{ maxWidth: 1080, margin: '0 auto', padding: '12px 16px 0' }}><InstallBanner /></div>
      )}
      {!listMode && !inviteParam && user?.id && <FirstSteps user={user} onVisibleChange={setFirstStepsVisible} />}
      {!listMode && !inviteParam && user?.id && <HomeNow user={user} firstStepsVisible={firstStepsVisible} />}
      {!listMode && user?.id && <HomePhotoWall user={user} />}
      {!listMode && user && (
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '0 16px 32px', display: 'flex', gap: 16 }}>
          <Link to="/explore?tab=photos" className="explore-more" style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, textDecoration: 'none', padding: '10px 0' }}>사진 둘러보기 →</Link>
          <Link to="/explore?tab=works" className="explore-more" style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, textDecoration: 'none', padding: '10px 0' }}>작업 둘러보기 →</Link>
        </div>
      )}
      {listMode && (
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 16px 12px' }}>
        <TabSegment value={tab} onChange={handleTabChange} />
      </div>
      )}
      {!listMode ? null : tab === 'works' ? (
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '8px 20px 28px' }}>
          <WorkDiscovery />
        </div>
      ) : (
        <PhotoBrowser />
      )}
    </div>
  );
}
