import MyOutingHistory from '../components/gathering/MyOutingHistory';
import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { openAssistant } from '../components/assistant/ChatWidget';
import { useAuth } from '../contexts/AuthContext';
import { photoApi, authApi, seriesApi, portfolioApi } from '../services/api';
import type { PortfolioTemplate } from '@happiness/api-contract';
import { uploadImage } from '../services/uploadApi';
import { COLORS } from '../constants/colors';
import PortfolioLayoutPicker from '../components/portfolio/PortfolioLayoutPicker';
import PortfolioContentManager from '../components/portfolio/PortfolioContentManager';
import AnalyticsDashboard from '../components/analytics/AnalyticsDashboard';
import BoardList from '../components/moodboard/BoardList';
import EyeToggle from '../components/common/EyeToggle';
import { toast, ToastKind } from '../utils/toast';
import { safeHref } from '../utils/safeUrl';
import CountUp from '../components/common/CountUp';
import { apiErrorMessage } from '../utils/errorMessage';

/* ── 포트폴리오 템플릿 목록 ────────────────── */
const PORTFOLIO_TEMPLATES: { id: PortfolioTemplate; name: string; desc: string; preview: string; disabled?: boolean }[] = [
  { id: 'BLOCKS',    name: '직접 구성',   desc: '블록을 골라 순서·내용·색을 자유롭게', preview: '▤▥▤▥' },
  { id: 'EDITORIAL', name: '에디토리얼', desc: '단일 스크롤 · 무드 필터 · 히어로 이미지', preview: '▌▌▌▌▌▌' },
  { id: 'MINIMAL',   name: '미니멀',     desc: '깔끔한 그리드 · 라이트 배경 · 타이포 포커스', preview: '⊞⊞⊞⊞' },
  { id: 'SCRL',      name: '스크롤',     desc: '풀스크린 스냵 스크롤 · 몰입형 사진 감상', preview: '━━━━━━' },
  { id: 'DARK_ROOM', name: '다크룸',     desc: '순수 블랙 · 대형 타일 · 이미지 온리', preview: '░░░░░░' },
  { id: 'FILM',      name: '필름',       desc: '필름 스트립 · 시네마틱 레터박스', preview: '▐▐▐▐▐▐', disabled: true },
  { id: 'SPLIT',     name: '스플릿',     desc: '좌우 분할 · 텍스트/이미지 교차', preview: '▌│▐│▌│', disabled: true },
  { id: 'MOSAIC',    name: '모자이크',   desc: '자유형 콜라주 · 다양한 크기', preview: '▦▦▦▦▦▦', disabled: true },
];

// 탭 줄에는 4개만 — 분석은 업무 허브 링크·?tab=analytics, 설정은 톱니 버튼, 예약은 업무, 신고 내역은 설정 안
const TABS = [
  { key: 'photos',    label: '사진' },
  { key: 'saved',     label: '저장' },
  { key: 'series',    label: '작업' },
  { key: 'outings',   label: '출사 기록' },
  { key: 'analytics', label: '분석',   hidden: true },
  { key: 'settings',  label: '설정',   hidden: true },
];

const TAB_ICONS = {
  photos: '🖼️', saved: '🔖', series: '📚',
  analytics: '📊', outings: '📷', settings: '⚙️',
};

/* ── 태블릿(768~1023px)/데스크탑(≥1024px) 2컬럼 레이아웃 ──────────────
   모바일: 단일 세로 컬럼(기존 동작 유지). 768px 이상에서 좌 사이드바
   (아바타/통계/수직 탭 메뉴) + 우 콘텐츠 2컬럼으로 전환한다.
   (DESIGN_PROMPT_tablet-layouts.md C-2 스펙) */
const PROFILE_LAYOUT_CSS = `
  .profile-layout { max-width: 600px; margin: 0 auto; padding-bottom: 80px; }
  .profile-tabs {
    display: flex; border-bottom: 1px solid ${COLORS.border}; background: ${COLORS.surface};
    position: sticky; top: 56px; z-index: 10; overflow-x: auto;
  }
  .profile-tab-btn {
    flex: 1; padding: 14px 0; border: none; background: none; cursor: pointer;
    font-size: 13px; font-weight: 500; color: ${COLORS.textSecondary};
    border-bottom: 2px solid transparent; white-space: nowrap;
  }
  .profile-tab-btn.active { font-weight: 700; color: ${COLORS.primary}; border-bottom-color: ${COLORS.primary}; }
  .profile-tab-icon { display: none; }
  .profile-work-link { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 52px; padding: 0 20px;
    background: ${COLORS.surface}; border-bottom: 1px solid ${COLORS.border}; color: ${COLORS.text}; text-decoration: none; font-size: 15px; font-weight: 700; }
  .profile-work-link:active { background: ${COLORS.fill}; }
  .profile-work-link:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: -2px; }

  @media (min-width: 768px) {
    .profile-work-link { display: none; }
    .profile-layout { max-width: none; margin: 0; padding-bottom: 0; display: flex; flex-direction: row; min-height: calc(100vh - 60px); }
    .profile-sidebar {
      width: 260px; flex-shrink: 0; border-right: 1px solid ${COLORS.border};
      overflow-y: auto; padding: 28px 20px; background: ${COLORS.surface};
      display: flex; flex-direction: column; align-items: center; text-align: center;
    }
    .profile-cover { display: none; }
    .profile-avatar-wrap { margin-top: 0 !important; margin-left: 0 !important; }
    .profile-info { padding: 12px 0 0 !important; text-align: center; }
    .profile-info a { justify-content: center; }
    .profile-stats { margin-top: 16px !important; border-bottom: none !important; width: 100%; }
    .profile-content { flex: 1; overflow-y: auto; padding: 28px 24px; }

    .profile-tabs {
      flex-direction: column; position: static; overflow-x: visible; gap: 4px;
      border-bottom: none; background: transparent; width: 100%;
      margin-top: 20px; padding-top: 16px; border-top: 1px solid ${COLORS.border};
    }
    .profile-tab-btn {
      flex: none; text-align: left; padding: 10px 14px; border-radius: 8px;
      border-bottom: none; font-size: 14px;
    }
    .profile-tab-btn.active { background: ${COLORS.primaryLight}; font-weight: 600; border-bottom-color: transparent; }
    .profile-tab-icon { display: inline-block; margin-right: 8px; font-size: 16px; }
  }

  @media (min-width: 1024px) {
    .profile-sidebar { width: 300px; padding: 32px 24px; }
    .profile-content { padding: 32px 32px; }
  }
`;

const PHOTO_SORTS = [
  { label: '최신순',   sortBy: 'createdAt',   order: 'desc' },
  { label: '오래된순', sortBy: 'createdAt',   order: 'asc'  },
  { label: '좋아요순', sortBy: 'likesCount',  order: 'desc' },
  { label: '저장순',   sortBy: 'savesCount',  order: 'desc' },
];

const SPECIALTIES_OPTIONS = [
  '웨딩', '인물/포트레이트', '풍경', '제품/광고', '음식',
  '건축/인테리어', '스포츠/액션', '야생동물', '패션', '이벤트',
];

const PAGE_SIZE = 9;

/* ── 서브 컴포넌트 ─────────────────────── */

function PhotoGrid({ photos, onPhotoClick }: { photos?: any; onPhotoClick?: (...args: any[]) => any }) {
  if (!photos || photos.length === 0)
    return <Empty text="사진이 없습니다." />;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 2 }}>
      {photos.map(p => (
        <div key={p.id} onClick={() => onPhotoClick(p.id)}
          style={{ aspectRatio: '1', background: '#111', overflow: 'hidden', cursor: 'pointer' }}>
          <img loading="lazy" decoding="async" src={p.thumbnailUrl || p.imageUrl || p.image} alt={p.title}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        </div>
      ))}
    </div>
  );
}

function PhotoList({ photos, onPhotoClick }: { photos?: any; onPhotoClick?: (...args: any[]) => any }) {
  if (!photos || photos.length === 0)
    return <Empty text="사진이 없습니다." />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {photos.map(p => (
        <div key={p.id} onClick={() => onPhotoClick(p.id)}
          style={{ display: 'flex', gap: 12, padding: '10px 16px', background: COLORS.surface, cursor: 'pointer', alignItems: 'center' }}>
          <div style={{ width: 56, height: 56, borderRadius: 8, overflow: 'hidden', flexShrink: 0, background: '#111' }}>
            <img loading="lazy" decoding="async" src={p.thumbnailUrl || p.imageUrl || p.image} alt={p.title}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</div>
            <div style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 3, display: 'flex', gap: 10 }}>
              <span>좋아요 {p.likesCount ?? 0}</span>
              <span>저장 {p.savesCount ?? 0}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function SeriesList({ series, onSeriesClick }: { series?: any; onSeriesClick?: (...args: any[]) => any }) {
  if (!series || series.length === 0)
    return <Empty text="아직 묶은 작업이 없어요." />;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, padding: '0 16px' }}>
      {series.map(s => (
        <div key={s.id} onClick={() => onSeriesClick(s.id)}
          style={{ borderRadius: 12, overflow: 'hidden', cursor: 'pointer', border: `1px solid ${COLORS.border}`, background: COLORS.surface }}>
          <div style={{ aspectRatio: '16/9', background: COLORS.fill, overflow: 'hidden' }}>
            {s.coverUrl
              ? <img loading="lazy" decoding="async" src={s.coverUrl} alt={s.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28 }}>🏞</div>
            }
          </div>
          <div style={{ padding: '10px 12px' }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>{s.title}</div>
            {s.description && (
              <div style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {s.description}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function Empty({ text }: { text?: any }) {
  return (
    <div style={{ textAlign: 'center', padding: '40px 0', color: COLORS.textMuted, fontSize: 14 }}>{text}</div>
  );
}

function Toggle({ value, onChange }: { value?: any; onChange?: (...args: any[]) => any }) {
  return (
    <button onClick={onChange} style={{
      width: 48, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer',
      background: value ? COLORS.primary : COLORS.border,
      position: 'relative', transition: 'background 0.2s', flexShrink: 0,
    }}>
      <div style={{
        position: 'absolute', top: 3, left: value ? 25 : 3,
        width: 20, height: 20, borderRadius: '50%', background: '#fff',
        transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
      }} />
    </button>
  );
}

/* ── 메인 컴포넌트 ─────────────────────── */

export default function ProfilePage() {
  const { user, updateProfile, logout } = useAuth();
  const navigate = useNavigate();

  // ?tab=settings 처럼 주소로 탭을 열 수 있다(첫 3걸음 카드의 프로필 꾸미기 링크)
  const [activeTab, setActiveTab] = useState(() => {
    const t = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
    return TABS.some(x => x.key === t) ? t : 'photos';
  });
  const [stats, setStats] = useState(null);

  // 탭별 데이터
  const [myPhotos, setMyPhotos] = useState([]);
  const [savedPhotos, setSavedPhotos] = useState([]);
  const [seriesList, setSeriesList] = useState([]);
  const [loadingTab, setLoadingTab] = useState(false);

  // 내 작품 탭 옵션
  const [photosSort, setPhotosSort] = useState(0); // PHOTO_SORTS index
  const [photosView, setPhotosView] = useState('grid');
  const [photosPage, setPhotosPage] = useState(PAGE_SIZE);

  // 이미지 업로드
  const [coverHover, setCoverHover] = useState(false);
  const [avatarHover, setAvatarHover] = useState(false);
  const avatarInputRef = useRef(null);
  const coverInputRef = useRef(null);

  // 기본 정보 폼
  const [form, setForm] = useState({
    name: user?.name || '',
    tel: user?.tel || '',
    profileName: user?.profileName || '',
    instagramId: user?.instagramId || '',
    websiteUrl: user?.websiteUrl || '',
    location: user?.location || '',
    bio: user?.bio || '',
    specialties: user?.specialties ? user.specialties.split(',').map(s => s.trim()).filter(Boolean) : [],
    portfolioLayout: user?.portfolioLayout || 'grid',
  });
  const [formErrors, setFormErrors] = useState<Record<string, any>>({});
  const [savingForm, setSavingForm] = useState(false);

  // 계정 설정 토글
  const [toggles, setToggles] = useState({
    publicProfile: user?.publicProfile ?? true,
    emailNotifications: user?.emailNotifications ?? true,
  });

  // 비밀번호 변경
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState<Record<string, any>>({});
  const [savingPw, setSavingPw] = useState(false);

  // 계정 삭제
  const [deleteStep, setDeleteStep] = useState(0);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);


  // 포트폴리오 템플릿
  const [portfolioTemplate, setPortfolioTemplate] = useState<PortfolioTemplate>('EDITORIAL');
  const [savingTemplate, setSavingTemplate] = useState(false);

  // 소셜 가입(비밀번호 없음)이면 비밀번호 변경을 숨긴다. 이메일 가입은 provider 'local'(옛 계정은 null)
  const socialProvider = user?.provider && user.provider !== 'local' ? user.provider : null;
  const PROVIDER_LABEL = { kakao: '카카오', google: 'Google', naver: '네이버', apple: 'Apple' };
  const [showPw, setShowPw] = useState(false);
  const avatarLetter = (user?.name || user?.email || '?').charAt(0).toUpperCase();

  const showToast = (msg: string, kind: ToastKind = 'success') => { toast(msg, { kind }); };

  // 통계
  useEffect(() => {
    if (!user?.id) return;
    authApi.getStats(user.id).then(res => setStats(res?.data ?? res)).catch(() => {});
  }, [user?.id]);

  // 현재 포트폴리오 템플릿 로드
  useEffect(() => {
    if (!user?.profileName) return;
    portfolioApi.getConfig(user.profileName)
      .then(cfg => { if (cfg?.template) setPortfolioTemplate(cfg.template as PortfolioTemplate); })
      .catch(() => {});
  }, [user?.profileName]);

  const handleTemplateSave = async () => {
    if (!user?.profileName) { showToast('포트폴리오 주소(profileName)를 먼저 설정해주세요.', 'info'); return; }
    setSavingTemplate(true);
    try {
      await portfolioApi.updateTemplate(user.profileName, { template: portfolioTemplate });
      showToast('포트폴리오 템플릿이 저장되었습니다.');
    } catch (err) {
      showToast(apiErrorMessage(err, '저장에 실패했습니다.'), 'error');
    } finally { setSavingTemplate(false); }
  };

  // 탭별 데이터 로드
  useEffect(() => {
    if (!user?.id) return;
    if (activeTab === 'saved') {
      setLoadingTab(true);
      photoApi.getSaved(user.id)
        .then(res => setSavedPhotos(res?.data ?? (Array.isArray(res) ? res : [])))
        .catch(() => {}).finally(() => setLoadingTab(false));
    } else if (activeTab === 'series') {
      setLoadingTab(true);
      seriesApi.getMine()
        .then(res => setSeriesList(Array.isArray(res) ? res : []))
        .catch(() => {}).finally(() => setLoadingTab(false));
    }
  }, [activeTab, user?.id]);

  // 내 작품 정렬 변경 시 재로드
  useEffect(() => {
    if (!user?.id) return;
    setLoadingTab(true);
    const { sortBy, order } = PHOTO_SORTS[photosSort];
    photoApi.getByMember(user.id, { sortBy, order })
      .then(res => {
        setMyPhotos(res.data ?? []);
        setPhotosPage(PAGE_SIZE);
      })
      .catch(() => {})
      .finally(() => setLoadingTab(false));
  }, [user?.id, photosSort]);

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await uploadImage(file, 'avatars');
      await updateProfile({ avatarUrl: result.url });
      showToast('프로필 사진이 업데이트되었습니다.');
    } catch { showToast('이미지 업로드에 실패했습니다.', 'error'); }
  };

  const handleCoverChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await uploadImage(file, 'covers');
      await updateProfile({ coverUrl: result.url });
      showToast('커버 사진이 업데이트되었습니다.');
    } catch { showToast('이미지 업로드에 실패했습니다.', 'error'); }
  };

  const handleToggle = async (key) => {
    const newVal = !toggles[key];
    setToggles(prev => ({ ...prev, [key]: newVal }));
    try {
      await updateProfile({ [key]: newVal });
    } catch {
      setToggles(prev => ({ ...prev, [key]: !newVal }));
      showToast('설정 저장에 실패했습니다.', 'error');
    }
  };

  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setForm(p => ({ ...p, [name]: value }));
    setFormErrors(p => ({ ...p, [name]: '' }));
  };

  const toggleSpecialty = (s) => {
    setForm(p => ({
      ...p,
      specialties: p.specialties.includes(s)
        ? p.specialties.filter(x => x !== s)
        : [...p.specialties, s],
    }));
  };

  const validateForm = () => {
    const errs: Record<string, any> = {};
    if (!form.name.trim()) errs.name = '이름을 입력해주세요.';
    if (form.profileName && !/^[a-z0-9-]+$/.test(form.profileName))
      errs.profileName = '영문 소문자, 숫자, 하이픈만 사용 가능합니다.';
    if (form.websiteUrl && !/^https?:\/\//.test(form.websiteUrl))
      errs.websiteUrl = 'http:// 또는 https://로 시작해야 합니다.';
    return errs;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const errs = validateForm();
    if (Object.keys(errs).length) { setFormErrors(errs); return; }
    setSavingForm(true);
    try {
      await updateProfile({
        name: form.name, tel: form.tel,
        profileName: form.profileName, instagramId: form.instagramId,
        websiteUrl: form.websiteUrl, location: form.location,
        bio: form.bio, specialties: form.specialties.join(', '),
        portfolioLayout: form.portfolioLayout,
      });
      showToast('프로필이 저장되었습니다.');
    } catch (err) {
      showToast(err.message || '저장에 실패했습니다.', 'error');
    } finally { setSavingForm(false); }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    const errs: Record<string, any> = {};
    if (!pwForm.current) errs.current = '현재 비밀번호를 입력해주세요.';
    if (pwForm.next.length < 8) errs.next = '비밀번호는 8자 이상이어야 합니다.';
    if (pwForm.next !== pwForm.confirm) errs.confirm = '비밀번호가 일치하지 않습니다.';
    if (Object.keys(errs).length) { setPwErrors(errs); return; }
    setSavingPw(true);
    try {
      await authApi.changePassword(user.id, { currentPassword: pwForm.current, newPassword: pwForm.next });
      setPwForm({ current: '', next: '', confirm: '' });
      showToast('비밀번호가 변경되었습니다.');
    } catch (err) {
      showToast(err.message || '비밀번호 변경에 실패했습니다.', 'error');
    } finally { setSavingPw(false); }
  };

  const handleDeleteAccount = async () => {
    if (deleteEmail !== user?.email) return;
    setDeletingAccount(true);
    try {
      await authApi.deleteAccount(user.id);
      logout();
      navigate('/login');
    } catch (err) {
      showToast(err.message || '계정 삭제에 실패했습니다.', 'error');
      setDeletingAccount(false);
    }
  };

  // 문의 수는 업무 메뉴 배지가 보여 주므로 여기선 작품 반응만
  const statItems = [
    { label: '사진',   value: stats?.photoCount          ?? myPhotos.length },
    { label: '좋아요', value: stats?.totalLikes           ?? 0 },
    { label: '저장됨', value: stats?.totalSaves           ?? 0 },
  ];

  const visiblePhotos = myPhotos.slice(0, photosPage);
  const visibleSaved  = savedPhotos.slice(0, photosPage);

  /* ── 렌더 ──────────────────────── */
  return (
    <div className="profile-layout">
      <style>{PROFILE_LAYOUT_CSS}</style>


      <aside className="profile-sidebar">

      {/* Cover */}
      <div
        className="profile-cover"
        style={{ position: 'relative', height: 180, cursor: 'pointer', overflow: 'hidden' }}
        onMouseEnter={() => setCoverHover(true)}
        onMouseLeave={() => setCoverHover(false)}
        onClick={() => coverInputRef.current?.click()}
      >
        {user?.coverUrl
          ? <img src={user.coverUrl} alt="cover" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <div style={{ width: '100%', height: '100%', background: COLORS.primaryLight }} />
        }
        {coverHover && (
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 600, gap: 6 }}>
            커버 사진 변경
          </div>
        )}
        <input ref={coverInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleCoverChange} />
      </div>

      {/* Avatar */}
      <div className="profile-avatar-wrap" style={{ position: 'relative', marginTop: -42, marginLeft: 24, display: 'inline-block' }}>
        <div
          style={{
            width: 84, height: 84, borderRadius: '50%',
            background: user?.avatarUrl ? 'transparent' : COLORS.primary,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 30, fontWeight: 800, color: '#fff',
            border: '4px solid #fff', boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
            overflow: 'hidden', cursor: 'pointer', position: 'relative',
          }}
          onMouseEnter={() => setAvatarHover(true)}
          onMouseLeave={() => setAvatarHover(false)}
          onClick={() => avatarInputRef.current?.click()}
        >
          {user?.avatarUrl
            ? <img src={user.avatarUrl} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : avatarLetter}
          {avatarHover && (
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>✏️</div>
          )}
        </div>
        <input ref={avatarInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
      </div>

      {/* User info */}
      <div className="profile-info" style={{ padding: '12px 24px 0', position: 'relative' }}>
        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'settings' ? 'photos' : 'settings')}
          aria-label="설정"
          aria-pressed={activeTab === 'settings'}
          className="profile-gear"
          style={{
            position: 'absolute', top: -40, right: 20, width: 44, height: 44, borderRadius: 22,
            border: `1px solid ${COLORS.border}`, background: activeTab === 'settings' ? COLORS.text : COLORS.surface,
            color: activeTab === 'settings' ? '#fff' : COLORS.text,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          }}
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </button>
        <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.text }}>{user?.name || '-'}</div>
        {user?.profileName && <div style={{ fontSize: 13, color: COLORS.textSecondary, marginTop: 2 }}>@{user.profileName}</div>}
        {user?.bio && <div style={{ fontSize: 13, color: COLORS.text, marginTop: 6, lineHeight: 1.6 }}>{user.bio}</div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {user?.location && <span style={tagStyle}>{user.location}</span>}
          {safeHref(user?.websiteUrl) && (
            <a href={safeHref(user.websiteUrl)} target="_blank" rel="noopener noreferrer" style={{ ...tagStyle, color: COLORS.primary, textDecoration: 'none' }}>웹사이트</a>
          )}
          {user?.instagramId && <span style={tagStyle}>📷 @{user.instagramId}</span>}
        </div>
      </div>

      {/* Stats */}
      <div className="profile-stats" style={{ display: 'flex', margin: '16px 0 0', borderTop: `1px solid ${COLORS.border}`, borderBottom: `1px solid ${COLORS.border}`, background: COLORS.surface }}>
        {statItems.map(({ label, value }, i) => (
          <div key={label} style={{ flex: 1, textAlign: 'center', padding: '12px 0', borderRight: i < statItems.length - 1 ? `1px solid ${COLORS.border}` : 'none' }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text }}><CountUp value={value} /></div>
            <div style={{ fontSize: 11, color: COLORS.textMuted, marginTop: 2 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* 휴대폰: 업무는 하단 탭 대신 여기서 (PC는 상단 메뉴에 그대로) */}
      <Link to="/workspace" className="profile-work-link">
        <span>업무 <span style={{ fontWeight: 500, fontSize: 13, color: COLORS.textMuted }}>· 문의·예약·일정·납품</span></span>
        <span aria-hidden="true" style={{ color: COLORS.textMuted }}>›</span>
      </Link>

      {/* Tabs */}
      <div className="profile-tabs">
        {TABS.filter(t => !t.hidden || t.key === activeTab).map(t => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`profile-tab-btn${activeTab === t.key ? ' active' : ''}`}
          >
            <span className="profile-tab-icon">{TAB_ICONS[t.key]}</span>
            {t.label}
          </button>
        ))}
      </div>

      </aside>

      {/* Tab content */}
      <div className="profile-content">
        {loadingTab && activeTab !== 'settings' ? (
          <div style={{ textAlign: 'center', padding: 40, color: COLORS.textMuted }}>불러오는 중...</div>
        ) : (
          <>
            {/* ── 내 작품 ── */}
            {activeTab === 'photos' && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 12px 8px', overflowX: 'auto' }}>
                  {PHOTO_SORTS.map((s, i) => (
                    <button key={i} onClick={() => setPhotosSort(i)} aria-pressed={photosSort === i} style={{
                      minHeight: 34, padding: '0 12px', borderRadius: 20, border: `1.5px solid ${photosSort === i ? COLORS.primary : COLORS.border}`,
                      background: photosSort === i ? COLORS.primaryLight : COLORS.surface,
                      color: photosSort === i ? COLORS.primary : COLORS.textSecondary,
                      fontSize: 12, fontWeight: photosSort === i ? 700 : 400, cursor: 'pointer', whiteSpace: 'nowrap',
                    }}>{s.label}</button>
                  ))}
                  <div style={{ marginLeft: 'auto', display: 'flex', gap: 2, flexShrink: 0 }}>
                    {[['grid', '⊞'], ['list', '☰']].map(([v, icon]) => (
                      <button key={v} onClick={() => setPhotosView(v)} aria-label={v === 'grid' ? '격자 보기' : '목록 보기'} aria-pressed={photosView === v} style={{
                        width: 36, height: 36, borderRadius: 8, border: `1.5px solid ${photosView === v ? COLORS.primary : COLORS.border}`,
                        background: photosView === v ? COLORS.primaryLight : COLORS.surface,
                        color: photosView === v ? COLORS.primary : COLORS.textSecondary,
                        fontSize: 16, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>{icon}</button>
                    ))}
                  </div>
                </div>
                {photosView === 'grid'
                  ? <PhotoGrid photos={visiblePhotos} onPhotoClick={id => navigate(`/photo/${id}`)} />
                  : <PhotoList photos={visiblePhotos} onPhotoClick={id => navigate(`/photo/${id}`)} />
                }
                {myPhotos.length > photosPage && (
                  <div style={{ textAlign: 'center', padding: '16px 0' }}>
                    <button onClick={() => setPhotosPage(p => p + PAGE_SIZE)} style={{ padding: '9px 24px', borderRadius: 20, border: `1.5px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                      더 보기 ({myPhotos.length - photosPage}개 남음)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ── 저장함 ── */}
            {activeTab === 'saved' && (
              <div>
                <BoardList />
                <h3 style={{ margin: '4px 0 12px', fontSize: 15, fontWeight: 800, color: COLORS.text }}>저장한 사진</h3>
                <PhotoGrid photos={visibleSaved} onPhotoClick={id => navigate(`/photo/${id}`)} />
                {savedPhotos.length > photosPage && (
                  <div style={{ textAlign: 'center', padding: '16px 0' }}>
                    <button onClick={() => setPhotosPage(p => p + PAGE_SIZE)} style={{ padding: '9px 24px', borderRadius: 20, border: `1.5px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                      더 보기
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ── 시리즈 ── */}
            {activeTab === 'series' && (
              <div style={{ paddingTop: 8 }}>
                <SeriesList series={seriesList} onSeriesClick={() => navigate('/series')} />
              </div>
            )}

            {/* ── 분석 ── */}
            {activeTab === 'analytics' && (
              <div>
                <AnalyticsDashboard memberId={user?.id} />
              </div>
            )}

            {/* ── SNAPDAY 출사 기록 ── */}
            {activeTab === 'outings' && <MyOutingHistory />}

            {/* ── 설정 ── */}
            {activeTab === 'settings' && (
              <div style={{ padding: '8px 16px' }}>

                {/* 기본 정보 */}
                <div style={sectionCard}>
                  <div style={sectionTitle}>기본 정보</div>
                  <form onSubmit={handleSave} noValidate>
                    {[
                      { label: '이름 *',         name: 'name',        placeholder: '홍길동' },
                      { label: '전화번호',        name: 'tel',         placeholder: '010-0000-0000', type: 'tel' },
                      { label: '포트폴리오 주소', name: 'profileName', placeholder: 'my-portfolio (영문 소문자·숫자·하이픈)' },
                      { label: '인스타그램 ID',  name: 'instagramId', placeholder: 'instagram_id (@ 제외)' },
                      { label: '웹사이트',        name: 'websiteUrl',  placeholder: 'https://example.com' },
                      { label: '활동 지역',       name: 'location',    placeholder: '서울 / 부산 / 제주 등' },
                    ].map(({ label, name, placeholder, type = 'text' }) => (
                      <div key={name} style={{ marginBottom: 14 }}>
                        <label style={labelStyle}>{label}</label>
                        <input type={type} name={name} value={form[name]} onChange={handleFormChange} placeholder={placeholder}
                          style={{ ...inputStyle, border: `1.5px solid ${formErrors[name] ? COLORS.danger : COLORS.border}` }} />
                        {formErrors[name] && <div style={{ color: COLORS.dangerText, fontSize: 12, marginTop: 3 }}>{formErrors[name]}</div>}
                      </div>
                    ))}
                    <div style={{ marginBottom: 14 }}>
                      <label style={labelStyle}>자기소개</label>
                      <textarea name="bio" value={form.bio} onChange={handleFormChange}
                        placeholder="작가 소개, 촬영 스타일 등을 작성해주세요." rows={4}
                        style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6, border: `1.5px solid ${COLORS.border}` }} />
                    </div>
                    <div style={{ marginBottom: 20 }}>
                      <label style={labelStyle}>전문 분야</label>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                        {SPECIALTIES_OPTIONS.map(s => (
                          <button key={s} type="button" onClick={() => toggleSpecialty(s)} style={{
                            padding: '6px 14px', borderRadius: 20, fontSize: 13, cursor: 'pointer',
                            border: `1.5px solid ${form.specialties.includes(s) ? COLORS.primary : COLORS.border}`,
                            background: form.specialties.includes(s) ? COLORS.primaryLight : COLORS.surface,
                            color: form.specialties.includes(s) ? COLORS.primary : COLORS.textSecondary,
                            fontWeight: form.specialties.includes(s) ? 700 : 400,
                          }}>{s}</button>
                        ))}
                      </div>
                    </div>
                    <button type="submit" disabled={savingForm} style={primaryBtn(savingForm)}>
                      {savingForm ? '저장 중...' : '프로필 저장'}
                    </button>
                  </form>
                </div>

                {/* 포트폴리오 레이아웃 */}
                <div style={sectionCard}>
                  <div style={sectionTitle}>포트폴리오 레이아웃</div>
                  <PortfolioLayoutPicker
                    value={form.portfolioLayout}
                    onChange={layout => setForm(p => ({ ...p, portfolioLayout: layout }))}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setSavingForm(true);
                      try {
                        await updateProfile({ portfolioLayout: form.portfolioLayout });
                        showToast('레이아웃이 저장되었습니다.');
                      } catch { showToast('저장에 실패했습니다.', 'error'); }
                      finally { setSavingForm(false); }
                    }}
                    disabled={savingForm}
                    style={{ ...primaryBtn(savingForm), marginTop: 14 }}
                  >
                    {savingForm ? '저장 중...' : '레이아웃 저장'}
                  </button>
                </div>

                {/* 포트폴리오 템플릿 */}
                <div style={sectionCard}>
                  <div style={sectionTitle}>포트폴리오 템플릿</div>
                  <div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 16, lineHeight: 1.5 }}>
                    공개 포트폴리오 페이지의 레이아웃 스타일을 선택합니다.
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, marginBottom: 16 }}>
                    {PORTFOLIO_TEMPLATES.map(tpl => {
                      const isSelected = portfolioTemplate === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          disabled={tpl.disabled}
                          onClick={() => !tpl.disabled && setPortfolioTemplate(tpl.id)}
                          style={{
                            padding: '12px 14px',
                            borderRadius: 12,
                            border: isSelected
                              ? `2px solid ${COLORS.primary}`
                              : `1.5px solid ${COLORS.border}`,
                            background: isSelected ? COLORS.primaryLight : COLORS.surface,
                            cursor: tpl.disabled ? 'not-allowed' : 'pointer',
                            textAlign: 'left',
                            opacity: tpl.disabled ? 0.45 : 1,
                            position: 'relative',
                            transition: 'border-color 0.15s, background 0.15s',
                          }}
                        >
                          {isSelected && (
                            <span style={{
                              position: 'absolute', top: 8, right: 10,
                              fontSize: 12, color: COLORS.primary, fontWeight: 700,
                            }}>✓</span>
                          )}
                          <div style={{
                            fontSize: 16, letterSpacing: '0.05em', marginBottom: 6,
                            color: isSelected ? COLORS.primary : COLORS.textSecondary,
                            fontFamily: 'monospace',
                          }}>
                            {tpl.preview}
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: isSelected ? COLORS.primary : COLORS.text, marginBottom: 3 }}>
                            {tpl.name}
                            {tpl.disabled && <span style={{ fontSize: 10, marginLeft: 5, color: COLORS.textMuted }}>준비 중</span>}
                          </div>
                          <div style={{ fontSize: 11, color: COLORS.textMuted, lineHeight: 1.4 }}>
                            {tpl.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {user?.profileName && portfolioTemplate === 'BLOCKS' ? (
                    <button
                      type="button"
                      onClick={() => navigate('/portfolio-builder')}
                      style={{ ...primaryBtn(false) }}
                    >
                      구성 편집하기 →
                    </button>
                  ) : user?.profileName ? (
                    <button
                      type="button"
                      disabled={savingTemplate}
                      onClick={handleTemplateSave}
                      style={{ ...primaryBtn(savingTemplate) }}
                    >
                      {savingTemplate ? '저장 중...' : '템플릿 저장'}
                    </button>
                  ) : (
                    <div style={{ fontSize: 12, color: COLORS.textMuted, padding: '10px 14px', background: COLORS.fill, borderRadius: 8, lineHeight: 1.5 }}>
                      템플릿을 저장하려면 먼저 <strong>포트폴리오 주소</strong>를 설정해주세요.
                    </div>
                  )}
                </div>

                {/* 포트폴리오 내용 — 추천사·언론/수상·패키지·클라이언트(템플릿과 직접 구성 블록이 여기 등록한 것을 보여 준다) */}
                <div style={sectionCard}>
                  <div style={sectionTitle}>포트폴리오 내용</div>
                  <PortfolioContentManager />
                </div>

                {/* 계정 설정 */}
                <div style={sectionCard}>
                  <div style={sectionTitle}>계정 설정</div>
                  {[
                    { key: 'publicProfile',       title: '포트폴리오 공개', desc: '비공개 시 /portfolio/:profileName 접근 불가' },
                    { key: 'emailNotifications',   title: '이메일 알림',    desc: '새 촬영 문의 접수 시 이메일 수신' },
                  ].map(({ key, title, desc }, i) => (
                    <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: i === 0 ? 16 : 0, marginBottom: i === 0 ? 16 : 0, borderBottom: i === 0 ? `1px solid ${COLORS.border}` : 'none' }}>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.text }}>{title}</div>
                        <div style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 2 }}>{desc}</div>
                      </div>
                      <Toggle value={toggles[key]} onChange={() => handleToggle(key)} />
                    </div>
                  ))}
                </div>

                {/* 로그인 방식 */}
                <div style={sectionCard}>
                  <div style={sectionTitle}>로그인 방식</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', background: COLORS.fill, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, color: COLORS.text, flexShrink: 0 }}>
                      {socialProvider === 'google' ? 'G' : socialProvider ? (PROVIDER_LABEL[socialProvider] || socialProvider).slice(0, 1) : '@'}
                    </div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.text }}>
                        {socialProvider ? `${PROVIDER_LABEL[socialProvider] || socialProvider}로 로그인` : '이메일로 로그인'}
                      </div>
                      <div style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 2 }}>{user?.email}</div>
                    </div>
                  </div>
                </div>

                {/* 비밀번호 변경 */}
                {!socialProvider && (
                  <div style={sectionCard}>
                    <div style={sectionTitle}>비밀번호 변경</div>
                    <form onSubmit={handlePasswordChange} noValidate>
                      {[
                        { label: '현재 비밀번호', key: 'current', placeholder: '현재 비밀번호 입력' },
                        { label: '새 비밀번호',   key: 'next',    placeholder: '8자 이상' },
                        { label: '비밀번호 확인', key: 'confirm', placeholder: '새 비밀번호 재입력' },
                      ].map(({ label, key, placeholder }) => (
                        <div key={key} style={{ marginBottom: 14 }}>
                          <label style={labelStyle}>{label}</label>
                          <div style={{ position: 'relative' }}>
                            <input type={showPw ? 'text' : 'password'} value={pwForm[key]}
                              onChange={e => { setPwForm(p => ({ ...p, [key]: e.target.value })); setPwErrors(p => ({ ...p, [key]: '' })); }}
                              placeholder={placeholder} aria-label={label}
                              autoComplete={key === 'current' ? 'current-password' : 'new-password'}
                              style={{ ...inputStyle, paddingRight: 46, border: `1.5px solid ${pwErrors[key] ? COLORS.danger : COLORS.border}` }} />
                            {/* 세 칸이 함께 보이고 숨는다(새 비밀번호와 확인을 나란히 비교) */}
                            <EyeToggle shown={showPw} onClick={() => setShowPw(v => !v)} />
                          </div>
                          {pwErrors[key] && <div style={{ color: COLORS.dangerText, fontSize: 12, marginTop: 3 }}>{pwErrors[key]}</div>}
                        </div>
                      ))}
                      <button type="submit" disabled={savingPw} style={primaryBtn(savingPw)}>
                        {savingPw ? '변경 중...' : '비밀번호 변경'}
                      </button>
                    </form>
                  </div>
                )}

                {/* AI 도움말 — 휴대폰에선 떠 있는 버튼 대신 여기서 연다 */}
                <button type="button" onClick={openAssistant}
                  style={{ ...sectionCard, width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', fontSize: 14, fontWeight: 600, color: COLORS.text, textAlign: 'left' }}>
                  <span>AI 도움말에게 앱 사용법 묻기</span><span aria-hidden="true" style={{ color: COLORS.textMuted }}>›</span>
                </button>

                {/* 신고 내역 — 예전엔 프로필 탭 */}
                <button type="button" onClick={() => navigate('/reports/mine')}
                  style={{ ...sectionCard, width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', fontSize: 14, fontWeight: 600, color: COLORS.text, textAlign: 'left' }}>
                  <span>내가 신고한 내역</span><span aria-hidden="true" style={{ color: COLORS.textMuted }}>›</span>
                </button>

                {/* 로그아웃 */}
                <div style={{ textAlign: 'center', padding: '8px 0' }}>
                  <button onClick={() => { logout(); navigate('/login'); }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: COLORS.textMuted, fontSize: 13, fontWeight: 600, padding: '8px 16px' }}>
                    로그아웃
                  </button>
                </div>

                {/* 계정 삭제 */}
                <div style={{ ...sectionCard, borderColor: '#fecaca', marginTop: 0 }}>
                  <div style={{ ...sectionTitle, color: COLORS.dangerText }}>계정 삭제</div>
                  {deleteStep === 0 && (
                    <>
                      <p style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 14, marginTop: 0, lineHeight: 1.6 }}>
                        계정을 삭제하면 모든 사진, 작업, 문의가 <strong>영구적으로 삭제</strong>됩니다. 이 작업은 취소할 수 없습니다.
                      </p>
                      <button onClick={() => setDeleteStep(1)} style={{ ...primaryBtn(false), background: COLORS.dangerDark }}>
                        계정 삭제
                      </button>
                    </>
                  )}
                  {deleteStep === 1 && (
                    <>
                      <p style={{ fontSize: 13, color: COLORS.dangerText, marginBottom: 10, marginTop: 0, fontWeight: 600 }}>
                        확인을 위해 아래 이메일 주소를 정확히 입력해주세요.
                      </p>
                      <p style={{ fontSize: 13, fontWeight: 700, color: COLORS.text, marginBottom: 10, background: COLORS.fill, padding: '8px 12px', borderRadius: 8 }}>
                        {user?.email}
                      </p>
                      <input
                        value={deleteEmail}
                        onChange={e => setDeleteEmail(e.target.value)}
                        placeholder="이메일 주소 입력"
                        style={{ ...inputStyle, border: `1.5px solid ${COLORS.danger}`, marginBottom: 12 }}
                      />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={() => { setDeleteStep(0); setDeleteEmail(''); }}
                          style={{ flex: 1, padding: '12px', borderRadius: 11, border: `1.5px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.textSecondary, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                          취소
                        </button>
                        <button
                          onClick={handleDeleteAccount}
                          disabled={deletingAccount || deleteEmail !== user?.email}
                          style={{ ...primaryBtn(deletingAccount || deleteEmail !== user?.email), flex: 1, background: (deletingAccount || deleteEmail !== user?.email) ? COLORS.textMuted : COLORS.danger }}>
                          {deletingAccount ? '삭제 중...' : '삭제 확인'}
                        </button>
                      </div>
                    </>
                  )}
                </div>

              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ── 스타일 상수 ─────────────────────── */

const tagStyle: React.CSSProperties = {
  fontSize: 12, color: COLORS.textSecondary,
  background: COLORS.fill, borderRadius: 20,
  padding: '3px 10px', display: 'inline-flex', alignItems: 'center', gap: 3,
};

const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: COLORS.textSecondary, marginBottom: 5 };

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 14px', borderRadius: 11,
  background: COLORS.fill, color: COLORS.text, fontSize: 14,
  outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit',
};

const sectionCard: React.CSSProperties = {
  background: COLORS.surface, border: `1px solid ${COLORS.border}`,
  borderRadius: 14, padding: '20px', marginBottom: 16,
};

const sectionTitle: React.CSSProperties = { fontSize: 14, fontWeight: 800, color: COLORS.text, marginBottom: 16 };

const primaryBtn = (disabled): React.CSSProperties => ({
  width: '100%', padding: '13px', borderRadius: 11, border: 'none',
  background: disabled ? COLORS.textMuted : COLORS.primary,
  color: '#fff', fontSize: 14, fontWeight: 700,
  cursor: disabled ? 'not-allowed' : 'pointer',
  boxShadow: disabled ? 'none' : '0 2px 12px rgba(17,17,17,0.3)',
});
