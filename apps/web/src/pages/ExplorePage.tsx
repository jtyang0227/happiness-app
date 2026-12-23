import React, { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import WorkDiscovery from '../components/discover/WorkDiscovery';
import PhotoBrowser from '../components/explore/PhotoBrowser';
import ExhibitionWall from '../components/explore/ExhibitionWall';
import GuestInvite from '../components/explore/GuestInvite';
import GuestTopBar from '../components/explore/GuestTopBar';
import HomeNow from '../components/explore/HomeNow';
import HomePhotoWall from '../components/explore/HomePhotoWall';
import FirstSteps from '../components/explore/FirstSteps';
import ExhibitionSection from '../components/explore/ExhibitionSection';
import InstallBanner from '../components/common/InstallBanner';
import SegmentedControl from '../components/common/SegmentedControl';
import { exploreSectionOf, exploreSectionOptions, type ExploreSection } from '../utils/exploreSection';

/**
 * 둘러보기 (/explore, 공개) — 맨 위 막대로 섹션을 고른다: 출사(회원은 홈) · 전시 · 사진 · 작업 (PLANNING_explore-section-modes.md).
 * 사진은 예전 갤러리(/)·목록(/list)·탐색 사진을 합친 PhotoBrowser, 작업은 작가를 가로지르는 작업 노트. ?tab=으로 공유 가능.
 */
export default function ExplorePage() {
  const { user } = useAuth();
  const [firstStepsVisible, setFirstStepsVisible] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const section = exploreSectionOf(searchParams);
  const inviteParam = searchParams.get('invite');
  const home = section === 'home';
  const guestView = home && (!user || !!inviteParam);

  const handleSection = useCallback((next: ExploreSection) => {
    setSearchParams(next === 'home' ? {} : { tab: next });
  }, [setSearchParams]);

  return (
    <div style={{ minHeight: 'var(--app-vh)', background: '#ffffff' }}>
      {!user && <GuestTopBar />}
      <div style={{ maxWidth: home && inviteParam ? 1080 : 1200, margin: '0 auto', padding: '12px 16px' }}>
        <SegmentedControl ariaLabel="둘러볼 섹션" options={exploreSectionOptions(!!user)} value={section} onChange={handleSection} style={{ maxWidth: 420 }} />
      </div>
      {/* 첫 섹션 맨 위는 사진 벽 — 로그인 없이 본다(주소로 들어오면 전시 모드 ShowPage가 먼저). 초대장 링크로 온 사람에게는 초대장이 먼저다 (2026-12-23 사용자 요청) */}
      {home && !inviteParam && <ExhibitionWall />}
      {/* 로그인 전 = 출사 초대장 만들기. 공유받은 초대장 링크(?invite=)는 로그인해도 그 초대장을 보여 준다.
          설치 안내는 초대장 화면에선 아래로 — 맨 위에 있으면 휴대폰 첫 화면에서 '모임 열기' 버튼을 밀어낸다 */}
      {home && !guestView && (
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '12px 16px 0' }}><InstallBanner /></div>
      )}
      {guestView && <GuestInvite initial={inviteParam} pinned={!!inviteParam} />}
      {guestView && (
        <div style={{ maxWidth: 1080, margin: '0 auto', padding: '12px 16px 0' }}><InstallBanner /></div>
      )}
      {home && !inviteParam && user?.id && <FirstSteps user={user} onVisibleChange={setFirstStepsVisible} />}
      {home && !inviteParam && user?.id && <HomeNow user={user} firstStepsVisible={firstStepsVisible} />}
      {home && user?.id && <HomePhotoWall user={user} />}
      {section === 'exhibitions' && <ExhibitionSection />}
      {section === 'works' && (
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '8px 20px 28px' }}>
          <WorkDiscovery />
        </div>
      )}
      {section === 'photos' && <PhotoBrowser />}
    </div>
  );
}
