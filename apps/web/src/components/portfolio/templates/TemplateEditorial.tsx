import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MOOD_COLORS, COLORS } from '../../../constants/colors';
import { mq } from '../../../constants/breakpoints';
import MagazineGrid from '../MagazineGrid';
import { seriesApi } from '../../../services/api';
import { testimonialApi, pressApi, brandApi } from '../../../services/portfolioApi';
import TestimonialsSection from '../TestimonialsSection';
import { WorkTypeFilter, filterWorksByType, pinnedFirst, FeaturedWorkCard } from '../WorkNotesSection';
import PressAwardsSection from '../PressAwardsSection';
import ClientLogoWall from '../ClientLogoWall';
import AcceptingBadge from '../../common/AcceptingBadge';
import { MoodSwatch } from '../../photo/MoodTag';
import AuthorGyeol from '../AuthorGyeol';
import CountUp from '../../common/CountUp';
import { safeHref } from '../../../utils/safeUrl';

/* ── 스크롤 진입 시 페이드+슬라이드업 리빌 ──────────── */
function Reveal({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); io.unobserve(el); }
    }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className="portfolio-reveal"
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(24px)',
        transition: 'opacity 0.6s cubic-bezier(0.4,0,0.2,1), transform 0.6s cubic-bezier(0.4,0,0.2,1)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/* ── Masonry Photo Item ──────────────────────────── */
function MasonryPhoto({ photo, onClick }: { photo?: any; onClick?: (...args: any[]) => any }) {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      onClick={() => onClick(photo.id)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        breakInside: 'avoid', marginBottom: 4, cursor: 'pointer',
        position: 'relative', overflow: 'hidden', display: 'block',
      }}
    >
      <img
        src={photo.thumbnailUrl || photo.imageUrl}
        alt={photo.title || '사진'}
        loading="lazy"
        style={{
          width: '100%', height: 'auto', display: 'block',
          transform: hovered ? 'scale(1.03)' : 'scale(1)',
          transition: 'transform 0.4s cubic-bezier(0.4,0,0.2,1)',
        }}
        onError={e => { (e.target as HTMLElement).style.display = 'none'; }}
      />
      <div style={{
        position: 'absolute', inset: 0,
        background: 'linear-gradient(transparent 50%, rgba(0,0,0,0.8) 100%)',
        opacity: hovered ? 1 : 0,
        transition: 'opacity 0.3s ease',
        display: 'flex', flexDirection: 'column',
        justifyContent: 'flex-end', padding: '16px 12px',
      }}>
        {photo.title && (
          <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.3, marginBottom: 4 }}>
            {photo.title}
          </div>
        )}
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>♡ {photo.likesCount ?? 0}</div>
      </div>
    </div>
  );
}

/* ── Series Card ─────────────────────────────────── */
function SeriesScrollCard({ series, onPhotoClick, workPath }: { series?: any; onPhotoClick?: (...args: any[]) => any; workPath?: any }) {
  const [detail, setDetail] = useState(null);
  const [open, setOpen] = useState(false);

  const handleClick = async () => {
    if (!open && !detail) {
      try {
        const res = await seriesApi.getOne(series.id);
        setDetail(res);
      } catch { setDetail({ photos: [] }); }
    }
    setOpen(v => !v);
  };

  return (
    <div style={{ flexShrink: 0, width: 240 }}>
      <div
        onClick={handleClick}
        style={{
          width: 240, borderRadius: 12, overflow: 'hidden',
          cursor: 'pointer', background: COLORS.surface,
          border: `1px solid ${COLORS.border}`,
          boxShadow: '0 2px 10px rgba(0,0,0,0.06)',
          transition: 'transform 0.2s',
        }}
        onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-4px)'; }}
        onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; }}
      >
        <div style={{ position: 'relative', height: 135, background: COLORS.surfaceDim, overflow: 'hidden' }}>
          {(() => {
            const imgs = (series.previewPhotos?.length ? series.previewPhotos : [series.coverImageUrl]).filter(Boolean);
            if (imgs.length === 0) {
              return <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, color: COLORS.textHint }}>✦</div>;
            }
            if (imgs.length === 1) {
              return <img loading="lazy" decoding="async" src={imgs[0]} alt={series.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} onError={e => { (e.target as HTMLElement).style.display = 'none'; }} />;
            }
            return (
              <div style={{ display: 'flex', gap: 2, height: '100%' }}>
                <div style={{ flex: 1.5, height: '100%' }}>
                  <img loading="lazy" decoding="async" src={imgs[0]} alt={series.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} onError={e => { (e.target as HTMLElement).style.display = 'none'; }} />
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <img loading="lazy" decoding="async" src={imgs[1]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} onError={e => { (e.target as HTMLElement).style.display = 'none'; }} />
                  </div>
                  {imgs[2] && (
                    <div style={{ flex: 1, overflow: 'hidden' }}>
                      <img loading="lazy" decoding="async" src={imgs[2]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} onError={e => { (e.target as HTMLElement).style.display = 'none'; }} />
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(transparent 60%, rgba(0,0,0,0.75) 100%)', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', bottom: 8, left: 10, fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.9)' }}>
            {series.photoCount ?? 0}장
          </div>
        </div>
        <div style={{ padding: '10px 12px' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.text, marginBottom: 2 }}>{series.title}</div>
          {series.description && (
            <div style={{ fontSize: 11, color: COLORS.textMuted, lineHeight: 1.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {series.description}
            </div>
          )}
        </div>
      </div>

      {/* 작업 노트 페이지 진입점 (PLANNING_portfolio-work-notes-concept.md AC-8) — 기존 펼침 동작은 유지 */}
      {workPath && (
        <Link
          to={workPath}
          style={{ display: 'inline-block', marginTop: 8, fontSize: 12, fontWeight: 700, color: COLORS.primary, textDecoration: 'none', padding: '4px 2px' }}
        >
          작업 노트 보기 →
        </Link>
      )}

      {open && detail && (
        <div style={{ marginTop: 8, background: COLORS.surfaceDim, borderRadius: 10, padding: 10, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
          {(detail.photos ?? []).slice(0, 6).map(p => (
            <div key={p.id} onClick={() => onPhotoClick(p.id)}
              style={{ aspectRatio: '1', borderRadius: 6, overflow: 'hidden', cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.opacity = '0.7'; }}
              onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
            >
              <img loading="lazy" decoding="async" src={p.thumbnailUrl || p.imageUrl} alt={p.title}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                onError={e => { (e.target as HTMLElement).style.display = 'none'; }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Main Editorial Template ─────────────────────── */
export default function TemplateEditorial({
  member, photos, series, photoCount, followerCount, followingCount, totalLikes,
  profileName, isOwnPage, following, followLoading, onFollow, onOpenFollowModal,
  onInquiry, onSlideshow, onPhotoClick, acceptingBookings,
}: { member?: any; photos?: any; series?: any; photoCount?: any; followerCount?: any; followingCount?: any; totalLikes?: any; profileName?: any; isOwnPage?: any; following?: any; followLoading?: any; onFollow?: (...args: any[]) => any; onOpenFollowModal?: (...args: any[]) => any; onInquiry?: (...args: any[]) => any; onSlideshow?: (...args: any[]) => any; onPhotoClick?: (...args: any[]) => any; acceptingBookings?: any }) {
  const navigate = useNavigate();
  const filterBarRef = useRef(null);
  const [moodFilter, setMoodFilter] = useState('');
  const [workType, setWorkType] = useState('');
  const [heroEntered, setHeroEntered] = useState(false);

  const [testimonials, setTestimonials] = useState([]);
  const [press, setPress] = useState([]);
  const [achievements, setAchievements] = useState([]);
  const [brands, setBrands] = useState([]);

  /* ── 신뢰 신호(추천사·언론·클라이언트) 로드 ── */
  useEffect(() => {
    const memberId = member?.id;
    if (!memberId) return;
    let cancelled = false;
    testimonialApi.list(memberId).then(res => { if (!cancelled) setTestimonials(res); }).catch(() => {});
    pressApi.list(memberId).then(res => {
      if (cancelled) return;
      setPress(res.press);
      setAchievements(res.achievements);
    }).catch(() => {});
    brandApi.list(memberId).then(res => { if (!cancelled) setBrands(res); }).catch(() => {});
    return () => { cancelled = true; };
  }, [member?.id]);

  /* ── 히어로 등장 애니메이션 트리거 (prefers-reduced-motion 사용자는 즉시 표시) ── */
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setHeroEntered(true);
      return;
    }
    const t = setTimeout(() => setHeroEntered(true), 30);
    return () => clearTimeout(t);
  }, []);

  const specialties = member?.specialties ? member.specialties.split(',').map(s => s.trim()).filter(Boolean) : [];
  const joinYear = member?.createdAt ? new Date(member.createdAt).getFullYear() : null;
  const availableMoods: string[] = [...new Set<string>(photos.map(p => p.colorMood).filter(Boolean))];
  const filteredPhotos = moodFilter ? photos.filter(p => p.colorMood === moodFilter) : photos;
  const hasCover = !!member?.coverUrl;
  const isMagazine = member?.portfolioLayout === 'magazine';

  const handlePhotoClick = onPhotoClick || ((id) => navigate(`/photo/${id}`));
  const pName = member?.profileName || profileName || '';

  return (
    <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg, color: COLORS.text }}>
      <style>{`
        @media (prefers-reduced-motion: reduce) {
          .portfolio-reveal { opacity: 1 !important; transform: none !important; transition: none !important; }
        }
      `}</style>

      {/* HERO */}
      <div style={{ position: 'relative', height: '82vh', minHeight: 480, overflow: 'hidden', display: 'flex', alignItems: 'flex-end' }}>
        {hasCover ? (
          <img src={member.coverUrl} alt="커버"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        ) : (
          <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(160deg, ${COLORS.darkSurface} 0%, ${COLORS.darkBg} 100%)` }} />
        )}

        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(0,0,0,0.1) 0%, rgba(0,0,0,0.4) 50%, rgba(0,0,0,0.92) 100%)' }} />

        {/* 고스트 타이포 — 이니셜을 배경 레이어로 깔아 매거진 커버 같은 깊이감을 만든다 */}
        <div aria-hidden="true" style={{
          position: 'absolute', right: '3%', bottom: '8%', zIndex: 0,
          fontSize: 'min(38vw, 320px)', fontWeight: 900, lineHeight: 1,
          color: 'rgba(255,255,255,0.045)', letterSpacing: '-0.05em',
          userSelect: 'none', pointerEvents: 'none',
        }}>
          {(member?.name ?? pName ?? '?').charAt(0)}
        </div>

        {/* 아래 통계 바(position absolute, 약 76px)에 버튼 줄이 깔리지 않도록 그 높이 + 여백만큼 띄운다 */}
        <div style={{ position: 'relative', width: '100%', padding: '0 32px 104px', zIndex: 1 }}>
          <div style={{
            display: 'flex', alignItems: 'flex-end', gap: 14, marginBottom: 20,
            opacity: heroEntered ? 1 : 0, transform: heroEntered ? 'translateY(0)' : 'translateY(18px)',
            transition: 'opacity 0.6s cubic-bezier(0.4,0,0.2,1), transform 0.6s cubic-bezier(0.4,0,0.2,1)',
          }}>
            <div style={{
              width: 72, height: 72, borderRadius: '50%', flexShrink: 0,
              background: 'rgba(255,255,255,0.14)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 28, fontWeight: 800, color: '#fff',
              border: '2.5px solid rgba(255,255,255,0.25)', overflow: 'hidden',
              boxShadow: '0 4px 24px rgba(0,0,0,0.35)',
            }}>
              {member?.avatarUrl
                ? <img src={member.avatarUrl} alt={member.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : (member?.name?.charAt(0) ?? '?')}
            </div>

            {/* 시그니처 스탬프 — 작가의 도장/서명처럼 기능하는 배지 */}
            <div style={{
              width: 50, height: 50, borderRadius: '50%', flexShrink: 0,
              border: '1.5px solid rgba(255,255,255,0.7)', background: 'rgba(255,255,255,0.06)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transform: 'rotate(-10deg)', marginBottom: 2,
            }}>
              <span style={{ fontSize: 18, color: '#fff', fontWeight: 900 }}>✦</span>
            </div>
          </div>

          <h1 style={{
            fontSize: 'clamp(34px, 6.5vw, 68px)', fontWeight: 900, color: '#fff',
            letterSpacing: '-0.03em', lineHeight: 1.02, marginBottom: 10,
            opacity: heroEntered ? 1 : 0, transform: heroEntered ? 'translateY(0)' : 'translateY(22px)',
            transition: 'opacity 0.65s cubic-bezier(0.4,0,0.2,1) 0.08s, transform 0.65s cubic-bezier(0.4,0,0.2,1) 0.08s',
          }}>
            {member?.name ?? pName}
          </h1>

          <div style={{
            display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 20,
            opacity: heroEntered ? 1 : 0, transform: heroEntered ? 'translateY(0)' : 'translateY(18px)',
            transition: 'opacity 0.6s cubic-bezier(0.4,0,0.2,1) 0.16s, transform 0.6s cubic-bezier(0.4,0,0.2,1) 0.16s',
          }}>
            <span style={{ fontSize: 14, color: 'rgba(255,255,255,0.45)', letterSpacing: '0.02em' }}>@{pName}</span>
            {joinYear && <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)' }}>· Since {joinYear}</span>}
            {member?.location && <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)' }}>· {member.location}</span>}
            {acceptingBookings && <AcceptingBadge to={`/booking/${pName}`} />}
            {specialties.map(sp => (
              <span key={sp} style={{ padding: '3px 10px', borderRadius: 20, background: 'rgba(255,255,255,0.22)', fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.75)', border: '1px solid rgba(255,255,255,0.15)' }}>{sp}</span>
            ))}
          </div>

          <div style={{
            display: 'flex', gap: 10, flexWrap: 'wrap',
            opacity: heroEntered ? 1 : 0, transform: heroEntered ? 'translateY(0)' : 'translateY(18px)',
            transition: 'opacity 0.6s cubic-bezier(0.4,0,0.2,1) 0.24s, transform 0.6s cubic-bezier(0.4,0,0.2,1) 0.24s',
          }}>
            {safeHref(member?.websiteUrl) && (
              <a href={safeHref(member.websiteUrl)} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '9px 18px', borderRadius: 24, background: 'rgba(255,255,255,0.24)', color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: 600, textDecoration: 'none', border: '1px solid rgba(255,255,255,0.2)' }}>
                웹사이트
              </a>
            )}
            {member?.instagramId && (
              <a href={`https://instagram.com/${member.instagramId}`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '9px 18px', borderRadius: 24, background: 'rgba(255,255,255,0.24)', color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: 600, textDecoration: 'none', border: '1px solid rgba(255,255,255,0.2)' }}>
                @ Instagram
              </a>
            )}
            {onFollow && (
              <button onClick={onFollow} disabled={followLoading} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 22px', borderRadius: 24, fontSize: 13, fontWeight: 700, border: following ? '1px solid rgba(255,255,255,0.2)' : 'none', background: following ? 'rgba(255,255,255,0.22)' : '#FFFFFF', color: following ? '#fff' : '#111111', cursor: followLoading ? 'not-allowed' : 'pointer', opacity: followLoading ? 0.7 : 1 }}>
                {following ? '✓ 팔로잉' : '+ 팔로우'}
              </button>
            )}
            <button
              onClick={() => onInquiry ? onInquiry() : navigate(`/inquiry/${pName}?memberId=${member?.id ?? ''}`)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 22px', borderRadius: 24, fontSize: 13, fontWeight: 700, border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(255,255,255,0.28)', color: '#fff', cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.4)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.28)'; }}
            >촬영 문의하기</button>
            <button
              onClick={() => onSlideshow ? onSlideshow() : navigate(`/portfolio/${pName}/slideshow`)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 24, fontSize: 13, fontWeight: 600, background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.2)', color: COLORS.darkText, cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.28)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.18)'; }}
            >슬라이드쇼</button>
            <button
              onClick={() => window.location.assign(`/exhibit/${encodeURIComponent(pName)}`)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 24, fontSize: 13, fontWeight: 600, background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.2)', color: COLORS.darkText, cursor: 'pointer' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.28)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.18)'; }}
            >전시 모드</button>
          </div>
        </div>

        {/* Stats Bar */}
        <div style={{
          position: 'absolute', bottom: 0, left: 0, right: 0,
          background: 'rgba(0,0,0,0.65)',
          borderTop: '1px solid rgba(255,255,255,0.07)',
          display: 'flex', justifyContent: 'center', gap: 0,
        }}>
          {[
            { value: photoCount ?? photos.length, label: '작품' },
            { value: followerCount ?? 0, label: '팔로워', onClick: onOpenFollowModal ? () => onOpenFollowModal('followers') : null },
            { value: followingCount ?? 0, label: '팔로잉', onClick: onOpenFollowModal ? () => onOpenFollowModal('following') : null },
            { value: totalLikes ?? 0, label: '총 좋아요' },
            ...(series?.length > 0 ? [{ value: series.length, label: '작업' }] : []),
          ].map((stat, i, arr) => (
            <div key={stat.label} onClick={stat.onClick} style={{ flex: 1, maxWidth: 160, padding: '14px 0', textAlign: 'center', cursor: stat.onClick ? 'pointer' : 'default', borderRight: i < arr.length - 1 ? '1px solid rgba(255,255,255,0.07)' : 'none' }}
              onMouseEnter={e => { if (stat.onClick) e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
            >
              <div style={{ fontSize: 20, fontWeight: 800, color: '#fff', letterSpacing: '-0.01em' }}><CountUp value={stat.value} /></div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: 2 }}>{stat.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 대표 작업 — 작가가 고정한 1건 (없으면 null) */}
      <FeaturedWorkCard series={series} profileName={member?.profileName} />

      {/* BIO */}
      {member?.bio && (
        <Reveal style={{ maxWidth: 640, margin: '0 auto', padding: '52px 32px 32px', textAlign: 'center' }}>
          <p style={{ fontSize: 15, lineHeight: 1.8, color: COLORS.textSecondary, fontStyle: 'italic', wordBreak: 'keep-all' }}>"{member.bio}"</p>
        </Reveal>
      )}

      {/* SPECIALTIES */}
      {specialties.length > 0 && (
        <div style={{ maxWidth: 800, margin: '0 auto', padding: `${member?.bio ? '0' : '52px'} 32px 40px`, borderBottom: `1px solid ${COLORS.border}` }}>
          <Reveal style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <div style={{ flex: 1, height: 1, background: COLORS.border }} />
            <span style={{ fontSize: 12, fontWeight: 700, color: COLORS.textMuted, letterSpacing: '0.15em', textTransform: 'uppercase' }}>전문 분야</span>
            <div style={{ flex: 1, height: 1, background: COLORS.border }} />
          </Reveal>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {specialties.map(sp => {
              const EMOJI_MAP = {
                '웨딩':        '💍',
                '인물/포트레이트': '👤',
                '풍경':        '🌄',
                '제품/광고':    '📦',
                '음식':        '🍽',
                '건축/인테리어': '🏛',
                '스포츠/액션':  '⚡',
                '야생동물':     '🦁',
                '패션':        '👗',
                '이벤트':      '🎊',
              };
              const emoji = EMOJI_MAP[sp] || '✦';
              return (
                <div key={sp} style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '10px 20px', borderRadius: 12,
                  background: COLORS.surfaceDim,
                  border: `1px solid ${COLORS.border}`,
                }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, letterSpacing: '0.01em' }}>{sp}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 작가의 결 — 결 카드 3장, 누르면 아래 분위기 필터와 같은 결로 */}
      <AuthorGyeol photos={photos} active={moodFilter}
        onPick={(m) => { setMoodFilter(m); filterBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />

      {/* MOOD FILTER */}
      {availableMoods.length > 0 && (
        <div ref={filterBarRef} style={{ position: 'sticky', top: 0, zIndex: 10, background: COLORS.surface, borderBottom: `1px solid ${COLORS.border}`, padding: '12px 20px', display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
          <style>{`div::-webkit-scrollbar { display: none; }`}</style>
          <button onClick={() => setMoodFilter('')} style={{ flexShrink: 0, minHeight: 36, padding: '0 16px', borderRadius: 20, fontSize: 13, fontWeight: 700, border: !moodFilter ? `1.5px solid ${COLORS.primary}` : `1.5px solid ${COLORS.border}`, background: !moodFilter ? COLORS.primaryLight : 'transparent', color: !moodFilter ? COLORS.primary : COLORS.textMuted, cursor: 'pointer' }}>전체 {photos.length}</button>
          {availableMoods.map(mood => {
            const md = MOOD_COLORS?.[mood];
            if (!md) return null;
            const active = moodFilter === mood;
            const count = photos.filter(p => p.colorMood === mood).length;
            return (
              <button key={mood} onClick={() => setMoodFilter(active ? '' : mood)} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 5, minHeight: 36, padding: '0 14px', borderRadius: 20, fontSize: 13, fontWeight: 700, border: `1px solid ${active ? COLORS.text : COLORS.border}`, background: active ? COLORS.text : 'transparent', color: active ? COLORS.surface : COLORS.textSecondary, cursor: 'pointer' }}>
                <MoodSwatch color={md.dot} tone={active ? 'dark' : 'light'} />
                {md.label} {count}
              </button>
            );
          })}
        </div>
      )}

      {/* GALLERY */}
      <style>{`.portfolio-masonry { columns: 4 220px; column-gap: 4px; } ${mq.tablet} { .portfolio-masonry { columns: 3; } } ${mq.mobile} { .portfolio-masonry { columns: 2; } }`}</style>

      {filteredPhotos.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '100px 0', color: COLORS.textHint, fontSize: 15 }}>
          {moodFilter ? '해당 분위기의 작품이 없습니다.' : '아직 등록된 작품이 없습니다.'}
        </div>
      ) : isMagazine ? (
        <div style={{ padding: '4px' }}>
          <MagazineGrid photos={filteredPhotos} onPhotoClick={handlePhotoClick} />
        </div>
      ) : (
        <div className="portfolio-masonry" style={{ padding: '4px 4px' }}>
          {filteredPhotos.map(photo => (
            <MasonryPhoto key={photo.id} photo={photo} onClick={handlePhotoClick} />
          ))}
        </div>
      )}

      {/* SERIES */}
      {series?.length > 0 && (
        <div style={{ padding: '60px 0 48px', borderTop: `1px solid ${COLORS.border}` }}>
          <div style={{ padding: '0 24px 20px' }}>
            <Reveal style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, height: 1, background: COLORS.border }} />
              <span style={{ fontSize: 11, fontWeight: 700, color: COLORS.textMuted, letterSpacing: '0.15em', textTransform: 'uppercase' }}>컬렉션 · {series.length}</span>
              <div style={{ flex: 1, height: 1, background: COLORS.border }} />
            </Reveal>
            {/* 촬영 유형 필터 — 작업 노트에 유형이 2개 이상일 때만 보인다 */}
            <WorkTypeFilter series={series} value={workType} onChange={setWorkType} style={{ justifyContent: 'center', marginTop: 16 }} />
          </div>
          <div style={{ display: 'flex', overflowX: 'auto', padding: '0 24px', scrollbarWidth: 'none' }}>
            {/* 카드가 화면보다 적으면 가운데(위 제목·필터와 같은 축), 넘치면 auto 여백이 0이 되어 왼쪽부터 스크롤 */}
            <div style={{ display: 'flex', gap: 16, margin: '0 auto' }}>
              {pinnedFirst(filterWorksByType(series, workType)).map(s => (
                <SeriesScrollCard key={s.id} series={s} onPhotoClick={handlePhotoClick}
                  workPath={member?.profileName ? `/portfolio/${member.profileName}/work/${s.id}` : null} />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 신뢰 신호 — 추천사 · 언론/수상 · 협업 클라이언트 (데이터가 없으면 각 컴포넌트가 null 반환) */}
      <Reveal><TestimonialsSection testimonials={testimonials} /></Reveal>
      <Reveal><PressAwardsSection press={press} achievements={achievements} /></Reveal>
      <Reveal><ClientLogoWall brands={brands} /></Reveal>

      {/* FOOTER CTA */}
      <div style={{ padding: '64px 24px 48px', textAlign: 'center', background: COLORS.surfaceDim, borderTop: `1px solid ${COLORS.border}` }}>
        <div style={{ fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', color: COLORS.textHint, marginBottom: 16 }}>Get in Touch</div>
        <h2 style={{ fontSize: 24, fontWeight: 800, color: COLORS.text, marginBottom: 8, letterSpacing: '-0.01em' }}>함께 작업하고 싶으신가요?</h2>
        <p style={{ fontSize: 13, color: COLORS.textMuted, marginBottom: 28, lineHeight: 1.7 }}>촬영 의뢰, 협업 제안, 작품 구매 문의를 보내주세요.</p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button onClick={() => navigate(`/inquiry/${pName}?memberId=${member?.id ?? ''}`)}
            style={{ padding: '14px 36px', borderRadius: 28, fontSize: 14, fontWeight: 700, border: 'none', background: COLORS.primary, color: '#fff', cursor: 'pointer' }}
            onMouseEnter={e => { e.currentTarget.style.background = COLORS.primaryDark; }}
            onMouseLeave={e => { e.currentTarget.style.background = COLORS.primary; }}>
            촬영 문의하기
          </button>
          <a href={`/booking/${pName}`}
            style={{ padding: '14px 36px', borderRadius: 28, fontSize: 14, fontWeight: 700, border: `1px solid ${COLORS.primary}`, background: COLORS.primaryLight, color: COLORS.primary, cursor: 'pointer', textDecoration: 'none', display: 'inline-block' }}
            onMouseEnter={e => { e.currentTarget.style.background = COLORS.primaryTonal; }}
            onMouseLeave={e => { e.currentTarget.style.background = COLORS.primaryLight; }}>
            촬영 예약
          </a>
        </div>
        <div style={{ marginTop: 40, fontSize: 11, color: COLORS.textHint, letterSpacing: '0.08em' }}>Happiness — 포트폴리오 갤러리</div>
      </div>
    </div>
  );
}
