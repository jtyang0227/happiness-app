import React, { Suspense, lazy, useEffect, useLayoutEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { LanguageProvider } from './contexts/LanguageContext';
import Header from './components/layout/Header';
import ProtectedRoute from './components/auth/ProtectedRoute';
import ChatWidget from './components/assistant/ChatWidget';
import HappyFollow from './components/assistant/HappyFollow';
import { UploadProvider } from './contexts/UploadContext';
import UploadTray from './components/upload/UploadTray';
import Toaster from './components/common/Toaster';
import ConfirmHost from './components/common/ConfirmHost';
import SiteNotices from './components/common/SiteNotices';
import useAuthStore from './store/authStore';
import { GLOBAL_KEYFRAMES } from './constants/animations';
import { trackPageView } from './utils/analytics';
import { initPwa, openFirstScreen } from './utils/pwa';

import LoginPage from './pages/LoginPage';
import ExplorePage from './pages/ExplorePage';
import ShowPage from './pages/ShowPage';
import { COLORS } from './constants/colors';

// 배포 직후 열려 있던 탭은 지워진 옛 chunk를 요청해 실패한다 — 한 번만 새로고침해 새 index.html을 받는다.
function lazyPage(load) {
  return lazy(() => load().then(
    (mod) => { try { sessionStorage.removeItem('chunk_reloaded'); } catch (_) {} return mod; },
    (err) => {
      let reloaded = true;
      try { reloaded = sessionStorage.getItem('chunk_reloaded') === '1'; sessionStorage.setItem('chunk_reloaded', '1'); } catch (_) {}
      if (!reloaded) { window.location.reload(); return new Promise(() => {}); }
      throw err;
    },
  ));
}

// 첫 화면(둘러보기·로그인)만 바로 싣고, 나머지 화면은 들어갈 때 내려받는다 — 에디터·어드민·분석 차트가 첫 로딩에 실리지 않게.
const SignUpPage = lazyPage(() => import('./pages/SignUpPage'));
const FindAccountPage = lazyPage(() => import('./pages/FindAccountPage'));
const ResetPasswordPage = lazyPage(() => import('./pages/ResetPasswordPage'));
const PhotoDetailPage = lazyPage(() => import('./pages/PhotoDetailPage'));
const ProfilePage = lazyPage(() => import('./pages/ProfilePage'));
const UnauthorizedPage = lazyPage(() => import('./pages/UnauthorizedPage'));
const PortfolioPage = lazyPage(() => import('./pages/PortfolioPage'));
const KakaoCallbackPage = lazyPage(() => import('./pages/KakaoCallbackPage'));
const GoogleCallbackPage = lazyPage(() => import('./pages/GoogleCallbackPage'));
const NaverCallbackPage = lazyPage(() => import('./pages/NaverCallbackPage'));
const AppleResultPage = lazyPage(() => import('./pages/AppleResultPage'));
const SeriesPage = lazyPage(() => import('./pages/SeriesPage'));
const InquiryFormPage = lazyPage(() => import('./pages/InquiryFormPage'));
const InquiryInboxPage = lazyPage(() => import('./pages/InquiryInboxPage'));
const FeedPage = lazyPage(() => import('./pages/FeedPage'));
const PhotoEditPage = lazyPage(() => import('./pages/PhotoEditPage'));
const PhotoUploadPage = lazyPage(() => import('./pages/PhotoUploadPage'));
const PortfolioSlideshowPage = lazyPage(() => import('./pages/PortfolioSlideshowPage'));
const WorkCasePage = lazyPage(() => import('./pages/WorkCasePage'));
const AdminDashboardPage = lazyPage(() => import('./pages/admin/AdminDashboardPage'));
const AdminGalleryOrderPage = lazyPage(() => import('./pages/admin/AdminGalleryOrderPage'));
const AdminMembersPage = lazyPage(() => import('./pages/admin/AdminMembersPage'));
const AdminPhotosPage = lazyPage(() => import('./pages/admin/AdminPhotosPage'));
const AdminCategoryPage = lazyPage(() => import('./pages/admin/AdminCategoryPage'));
const AdminTagsPage = lazyPage(() => import('./pages/admin/AdminTagsPage'));
const AdminModerationPage = lazyPage(() => import('./pages/admin/AdminModerationPage'));
const AdminCurationPage = lazyPage(() => import('./pages/admin/AdminCurationPage'));
const AdminOpsPage = lazyPage(() => import('./pages/admin/AdminOpsPage'));
const AdminMemberDetailPage = lazyPage(() => import('./pages/admin/AdminMemberDetailPage'));
const AdminCommentsPage = lazyPage(() => import('./pages/admin/AdminCommentsPage'));
const AdminSystemPage = lazyPage(() => import('./pages/admin/AdminSystemPage'));
const AdminAuditPage = lazyPage(() => import('./pages/admin/AdminAuditPage'));
const AdminNoticesPage = lazyPage(() => import('./pages/admin/AdminNoticesPage'));
const ClientDeliveryPage = lazyPage(() => import('./pages/ClientDeliveryPage'));
const DeliveriesPage = lazyPage(() => import('./pages/DeliveriesPage'));
const BookingPage = lazyPage(() => import('./pages/BookingPage'));
const BookingDashboard = lazyPage(() => import('./pages/BookingDashboard'));
const MeetsPage = lazyPage(() => import('./pages/MeetsPage'));
const MeetDetailPage = lazyPage(() => import('./pages/MeetDetailPage'));
const MyReportsPage = lazyPage(() => import('./pages/MyReportsPage'));
const GatheringsPage = lazyPage(() => import('./pages/GatheringsPage'));
const GatheringFormPage = lazyPage(() => import('./pages/GatheringFormPage'));
const GatheringDetailPage = lazyPage(() => import('./pages/GatheringDetailPage'));
const GatheringManagePage = lazyPage(() => import('./pages/GatheringManagePage'));
const GatheringAlbumPage = lazyPage(() => import('./pages/GatheringAlbumPage'));
const GatheringCalendarPage = lazyPage(() => import('./pages/GatheringCalendarPage'));
const IntegratedCalendarPage = lazyPage(() => import('./pages/IntegratedCalendarPage'));
const GatheringNotificationsPage = lazyPage(() => import('./pages/GatheringNotificationsPage'));
const OutingPollsPage = lazyPage(() => import('./pages/OutingPollsPage'));
const OutingPollPage = lazyPage(() => import('./pages/OutingPollPage'));
const OutingHolidaysPage = lazyPage(() => import('./pages/OutingHolidaysPage'));
const BestRankingPage = lazyPage(() => import('./pages/BestRankingPage'));
const GatheringStoryPage = lazyPage(() => import('./pages/GatheringStoryPage'));
const GatheringInstaPage = lazyPage(() => import('./pages/GatheringInstaPage'));
const HappyChatPage = lazyPage(() => import('./pages/HappyChatPage'));
const GatheringTicketPage = lazyPage(() => import('./pages/GatheringTicketPage'));
const GatheringCreditsPage = lazyPage(() => import('./pages/GatheringCreditsPage'));
const MoodboardPage = lazyPage(() => import('./pages/MoodboardPage'));
const SharedBoardPage = lazyPage(() => import('./pages/SharedBoardPage'));
const WorkspacePage = lazyPage(() => import('./pages/WorkspacePage'));
const PortfolioBuilderPage = lazyPage(() => import('./pages/PortfolioBuilderPage'));
const InstallPage = lazyPage(() => import('./pages/InstallPage'));
const WalkHallPage = lazyPage(() => import('./pages/WalkHallPage'));
const WallPiecePage = lazyPage(() => import('./pages/WallPiecePage'));
const SpringWaterPage = lazyPage(() => import('./pages/SpringWaterPage'));
const MonetDayPage = lazyPage(() => import('./pages/MonetDayPage'));
const GalleryRoomPage = lazyPage(() => import('./pages/GalleryRoomPage'));
const RainFieldPage = lazyPage(() => import('./pages/RainFieldPage'));
const IncursionPage = lazyPage(() => import('./pages/IncursionPage'));
const FireflyGrovePage = lazyPage(() => import('./pages/FireflyGrovePage'));
const EdoSeasonsPage = lazyPage(() => import('./pages/EdoSeasonsPage'));

const DARK_PATHS = ['/login', '/signup'];
const STANDALONE_PATHS = [
  '/',                   // 전시 모드
  ...DARK_PATHS,
  '/find-account',
  '/reset-password',
  '/oauth/kakao/callback',
  '/oauth/google/callback',
  '/oauth/naver/callback',
  '/oauth/apple/result',
  '/portfolio-builder',
  '/happy',              // 핀과 대화 — 자체 머리말·아래 입력 줄
];

// 화면 코드를 내려받는 동안 — 0.2초 안에 끝나면 아무것도 보이지 않게 늦게 나타난다
function RouteFallback() {
  return (
    <div role="status" aria-live="polite" className="route-fallback">
      <span className="route-fallback-spinner" aria-hidden="true" />
      <span className="sr-only">화면을 불러오는 중</span>
    </div>
  );
}

function AppShell() {
  const location = useLocation();

  // Firebase Analytics 페이지 조회 — 경로만(쿼리 제외, 비밀 토큰 경로는 가림)
  useEffect(() => { trackPageView(location.pathname); }, [location.pathname]);
  // 화면 가득 사진 벽은 바탕과 휴대폰 주소 줄까지 어둡게(앱이 뜨기 전은 public/first.js) — 다른 화면으로 가면 되돌린다
  const dark = location.pathname === '/' || location.pathname.startsWith('/exhibitions/wall/');
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('xw-dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? COLORS.darkBg : COLORS.bg);
  }, [dark]);
  const isStandalone = STANDALONE_PATHS.includes(location.pathname)
    || location.pathname.startsWith('/inquiry/')
    || location.pathname.startsWith('/proof/')
    || location.pathname.startsWith('/b/')
    || location.pathname.startsWith('/booking/')
    || location.pathname.startsWith('/admin')
    || location.pathname.startsWith('/exhibitions/')   // 걸어서 보는 전시(전체 화면)
    || /^\/portfolio\/[^/]+\/slideshow$/.test(location.pathname)
    || /^\/portfolio\/[^/]+\/gallery$/.test(location.pathname)   // 작가가 공개한 전시장(다크 전체 화면)
    || /^\/portfolio\/[^/]+\/work\/[^/]+$/.test(location.pathname)
    || /^\/photo\/\d+\/edit$/.test(location.pathname)
    || /^\/gatherings\/\d+\/insta$/.test(location.pathname)
    || /^\/gatherings\/\d+\/story$/.test(location.pathname)   // SNAPDAY 스토리 편집기(다크 전체 화면)
    || /^\/gatherings\/\d+\/ticket$/.test(location.pathname);  // 공연·전시 모임 오픈 순간 화면(다크 전체 화면)

  // Toss 플랫 디자인 — 로그인/회원가입 포함 전 화면 동일한 화이트 배경
  const bg = dark ? COLORS.darkBg : '#ffffff';

  return (
    <div style={{
      minHeight: 'var(--app-vh)',
      background: bg,
      position: 'relative',
    }}>
      <style>{GLOBAL_KEYFRAMES}{`
        @media (max-width: 767px) {
          .happiness-main { padding-bottom: calc(60px + env(safe-area-inset-bottom) + 16px) !important; }
        }
      `}</style>

      <a href="#main-content" className="skip-link">본문으로 건너뛰기</a>
      {!isStandalone && <Header />}
      {!isStandalone && <ChatWidget />}
      <HappyFollow />
      <UploadTray />
      <Toaster />
      <ConfirmHost />
      <main id="main-content" tabIndex={-1} className="happiness-main" style={{ paddingBottom: 40, outline: 'none' }}>
        {!isStandalone && <SiteNotices />}
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Standalone */}
          <Route path="/login"  element={<LoginPage />} />
          <Route path="/signup" element={<SignUpPage />} />
          <Route path="/find-account"   element={<FindAccountPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/install"          element={<InstallPage />} />
          <Route path="/oauth/kakao/callback"  element={<KakaoCallbackPage />} />
          <Route path="/oauth/google/callback" element={<GoogleCallbackPage />} />
          <Route path="/oauth/naver/callback"  element={<NaverCallbackPage />} />
          <Route path="/oauth/apple/result"    element={<AppleResultPage />} />

          {/* Public */}
          <Route path="/portfolio/:profileName" element={<PortfolioPage />} />
          <Route path="/portfolio/:profileName/slideshow" element={<PortfolioSlideshowPage />} />
          <Route path="/portfolio/:profileName/gallery" element={<WalkHallPage />} />
          <Route path="/portfolio/:profileName/work/:seriesId" element={<WorkCasePage />} />
          <Route path="/inquiry/:profileName" element={<InquiryFormPage />} />
          {/* 탐색 — 의뢰인이 로그인 없이 작가·작업을 찾을 수 있게 공개 (PLANNING_work-discovery.md) */}
          <Route path="/explore" element={<ExplorePage />} />
          {/* 전시 — 로그인 없이 본다 (PLANNING_explore-section-modes.md) */}
          <Route path="/exhibitions/hall" element={<WalkHallPage />} />
          <Route path="/exhibitions/wall/:piece" element={<WallPiecePage />} />
          <Route path="/exhibitions/spring-water" element={<SpringWaterPage />} />
          <Route path="/exhibitions/monet-day" element={<MonetDayPage />} />
          <Route path="/exhibitions/fuji-views" element={<GalleryRoomPage key="fuji" name="fuji" />} />
          <Route path="/exhibitions/paris-afternoon" element={<GalleryRoomPage key="paris" name="paris" />} />
          <Route path="/exhibitions/rain" element={<RainFieldPage />} />
          <Route path="/exhibitions/incursion" element={<IncursionPage />} />
          <Route path="/exhibitions/falling-earth" element={<Navigate to="/exhibitions/incursion" replace />} />
          <Route path="/exhibitions/firefly-grove" element={<FireflyGrovePage />} />
          <Route path="/exhibitions/edo-seasons" element={<EdoSeasonsPage />} />
          {/* 전시 모드 — happiness.io.kr로 들어오면 로그인 없이 화면 가득 전시부터 */}
          <Route path="/" element={<ShowPage />} />

          {/* Protected */}
          {/* 예전 목록(/list)은 탐색 사진 탭으로 합쳤다 — 북마크·외부 링크 보존용 리다이렉트 */}
          <Route path="/list" element={<Navigate to="/explore" replace />} />
          {/* 쉬운 사진 등록(PLANNING_easy-photo-upload.md) — 보정·편집기는 2026-12-06 제거(보정은 작가 PC 라이트룸에서) */}
          <Route path="/photo/new" element={<ProtectedRoute><PhotoUploadPage /></ProtectedRoute>} />
          <Route path="/photo/:id" element={<ProtectedRoute><PhotoDetailPage /></ProtectedRoute>} />
          <Route path="/photo/:id/edit" element={<ProtectedRoute><PhotoEditPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/series" element={<ProtectedRoute><SeriesPage /></ProtectedRoute>} />
          <Route path="/gallery/edit" element={<Navigate to="/exhibitions/hall" replace />} />
          <Route path="/portfolio-builder" element={<ProtectedRoute><PortfolioBuilderPage /></ProtectedRoute>} />
          <Route path="/inbox" element={<ProtectedRoute><InquiryInboxPage /></ProtectedRoute>} />
          <Route path="/feed" element={<ProtectedRoute><FeedPage /></ProtectedRoute>} />
          <Route path="/boards/:id" element={<ProtectedRoute><MoodboardPage /></ProtectedRoute>} />
          <Route path="/workspace" element={<ProtectedRoute><WorkspacePage /></ProtectedRoute>} />
          {/* 예전 사진 편집기 주소 — 북마크 보존용 */}
          <Route path="/editor" element={<Navigate to="/photo/new" replace />} />

          {/* Delivery & Booking (standalone) */}
          <Route path="/proof/:token" element={<ClientDeliveryPage />} />
          <Route path="/b/:token" element={<SharedBoardPage />} />
          <Route path="/booking/:profileName" element={<BookingPage />} />

          {/* Delivery & Booking (protected) */}
          <Route path="/deliveries" element={<ProtectedRoute><DeliveriesPage /></ProtectedRoute>} />
          <Route path="/bookings" element={<ProtectedRoute><BookingDashboard /></ProtectedRoute>} />

          {/* Integrated calendar (Feature 39) */}
          <Route path="/calendar" element={<ProtectedRoute><IntegratedCalendarPage /></ProtectedRoute>} />

          {/* Meets */}
          <Route path="/meets" element={<ProtectedRoute><MeetsPage /></ProtectedRoute>} />
          <Route path="/meets/:id" element={<ProtectedRoute><MeetDetailPage /></ProtectedRoute>} />

          {/* Reports */}
          <Route path="/reports/mine" element={<ProtectedRoute><MyReportsPage /></ProtectedRoute>} />

          {/* Gatherings — list/detail/album public; new/edit/manage/notifications require auth */}
          <Route path="/gatherings" element={<GatheringsPage />} />
          {/* SNAPDAY 월간 출사 투표 — 목록·달력 공개(응답은 로그인), 공휴일 관리는 관리자 */}
          <Route path="/gatherings/polls" element={<OutingPollsPage />} />
          <Route path="/gatherings/polls/holidays" element={<ProtectedRoute><OutingHolidaysPage /></ProtectedRoute>} />
          <Route path="/gatherings/polls/:id" element={<OutingPollPage />} />
          <Route path="/gatherings/best" element={<BestRankingPage />} />
          <Route path="/gatherings/notifications" element={<ProtectedRoute><GatheringNotificationsPage /></ProtectedRoute>} />
          <Route path="/gatherings/new" element={<ProtectedRoute><GatheringFormPage /></ProtectedRoute>} />
          <Route path="/gatherings/:id" element={<GatheringDetailPage />} />
          <Route path="/gatherings/:id/edit" element={<ProtectedRoute><GatheringFormPage /></ProtectedRoute>} />
          <Route path="/gatherings/:id/manage" element={<ProtectedRoute><GatheringManagePage /></ProtectedRoute>} />
          <Route path="/gatherings/:id/album" element={<GatheringAlbumPage />} />
          <Route path="/gatherings/:id/story" element={<ProtectedRoute><GatheringStoryPage /></ProtectedRoute>} />
          <Route path="/gatherings/:id/insta" element={<ProtectedRoute><GatheringInstaPage /></ProtectedRoute>} />
          <Route path="/happy" element={<ProtectedRoute><HappyChatPage /></ProtectedRoute>} />
          <Route path="/gatherings/:id/ticket" element={<ProtectedRoute><GatheringTicketPage /></ProtectedRoute>} />
          <Route path="/gatherings/:id/credits" element={<ProtectedRoute><GatheringCreditsPage /></ProtectedRoute>} />
          <Route path="/gatherings/calendar" element={<ProtectedRoute><GatheringCalendarPage /></ProtectedRoute>} />

          {/* Admin */}
          <Route path="/admin" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminDashboardPage /></ProtectedRoute>} />
          <Route path="/admin/gallery-order" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminGalleryOrderPage /></ProtectedRoute>} />
          <Route path="/admin/members" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminMembersPage /></ProtectedRoute>} />
          <Route path="/admin/photos" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminPhotosPage /></ProtectedRoute>} />
          <Route path="/admin/categories" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminCategoryPage /></ProtectedRoute>} />
          <Route path="/admin/tags" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminTagsPage /></ProtectedRoute>} />
          <Route path="/admin/moderation" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminModerationPage /></ProtectedRoute>} />
          <Route path="/admin/curation" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminCurationPage /></ProtectedRoute>} />
          <Route path="/admin/ops" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminOpsPage /></ProtectedRoute>} />
          <Route path="/admin/members/:id" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminMemberDetailPage /></ProtectedRoute>} />
          <Route path="/admin/comments" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminCommentsPage /></ProtectedRoute>} />
          <Route path="/admin/system" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminSystemPage /></ProtectedRoute>} />
          <Route path="/admin/audit" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminAuditPage /></ProtectedRoute>} />
          <Route path="/admin/notices" element={<ProtectedRoute requiredRoles={['ADMIN']}><AdminNoticesPage /></ProtectedRoute>} />

          <Route path="/unauthorized" element={<UnauthorizedPage />} />
          <Route path="*" element={<Navigate to="/explore" replace />} />
        </Routes>
        </Suspense>
      </main>
    </div>
  );
}

openFirstScreen();   // 이 파일은 브라우저에서만 실린다(pages/index.tsx ssr:false)

export default function App() {
  useEffect(() => {
    useAuthStore.getState().initialize();
    initPwa();
  }, []);

  // v7 기본은 화면 전환을 startTransition으로 감싼다 — v6처럼 바로 바꿔 지연 화면 대기 표시(RouteFallback)·주소 기반 효과를 그대로 둔다
  return (
    <BrowserRouter useTransitions={false}>
      <LanguageProvider>
        <AuthProvider>
          <UploadProvider>
            <AppShell />
          </UploadProvider>
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
