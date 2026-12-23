import React, { useState, useEffect, useRef } from 'react';
import type { BadgeKind } from '@happiness/api-contract';
import { useStreamEvent } from '../../hooks/useEventStream';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useUpload } from '../../contexts/UploadContext';
import { COLORS } from '../../constants/colors';
import { SPRING } from '../../constants/animations';
import { BP, mq } from '../../constants/breakpoints';
import { inquiryApi } from '../../services/api';
import meetApi from '../../services/meetApi';
import { gatheringApi } from '../../services/gatheringApi';
import Logo from '../common/Logo';
import { NAV_ITEMS, BOTTOM_NAV_ITEMS, visibleItems, isMenuActive } from './navConfig';
import NavIcon from './NavIcon';

const BADGE_KINDS: BadgeKind[] = ['inquiry', 'meet', 'gathering'];

export default function Header() {
  const { logout, user } = useAuth();
  const { pickPhotos } = useUpload();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingMeets, setPendingMeets] = useState(0);
  const [gatheringNotifCount, setGatheringNotifCount] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  const loadBadge = (kind: BadgeKind) => {
    if (!user?.id) return;
    if (kind === 'inquiry') inquiryApi.getUnreadCount(user.id).then(data => setUnreadCount(data?.count ?? 0)).catch(() => {});
    if (kind === 'meet') meetApi.getPendingCount().then(count => setPendingMeets(count || 0)).catch(() => {});
    if (kind === 'gathering') gatheringApi.getUnreadCount().then(data => setGatheringNotifCount(data?.count ?? 0)).catch(() => {});
  };

  // 화면을 열 때 한 번 + 실시간 연결이 될 때(ready)마다 다시 — 연결 직후의 ready는 방금 읽은 것과 같아서 건너뛴다
  const loadedAllAt = useRef(0);
  const loadAllBadges = () => { loadedAllAt.current = Date.now(); BADGE_KINDS.forEach(loadBadge); };

  useEffect(() => {
    if (!user?.id) return;
    loadAllBadges();
  }, [user?.id]);

  // 실시간 신호 — 예전엔 로그인 때 한 번만 조회해서 새로고침 전까지 배지가 그대로였다
  useStreamEvent((e) => {
    if (e.event === 'ready') { if (Date.now() - loadedAllAt.current > 5000) loadAllBadges(); }
    else if (e.event === 'badge') loadBadge(e.data.kind);
  }, !!user?.id);

  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target))
        setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleLogout = () => { logout(); navigate('/login'); };

  return (
    <>
      <style>{`
        ${mq.mobile} { .h-pc { display: none !important; } }
        ${mq.tabletUp} { .h-mobile { display: none !important; } }
        .nav-link {
          display: inline-flex; align-items: center; gap: 5px;
          padding: 5px 13px; border-radius: 10px;
          font-size: 14px; font-weight: 500;
          color: ${COLORS.textSecondary}; text-decoration: none;
          transition: color 0.15s;
          position: relative;
        }
        .nav-link:hover { color: ${COLORS.text}; }
        .nav-link.active {
          color: ${COLORS.text};
          font-weight: 700;
        }
        .avatar-btn { transition: transform 0.2s ${SPRING}; }
        .upload-btn { transition: background 0.15s ease, transform 0.12s ease; }
        .upload-btn:hover { background: ${COLORS.primaryDark} !important; }
        .upload-btn:active, .login-btn:active { transform: scale(0.97); }
        .upload-btn:focus-visible, .login-btn:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .login-btn:hover { background: ${COLORS.surfaceDim}; }
        .avatar-btn:hover { transform: scale(1.08); }
      `}</style>

      {/* ── PC Header — Cosmos 화이트 에디토리얼 ──────────── */}
      <header className="h-pc" style={{
        position: 'sticky', top: 0, zIndex: 200,
        height: 58,
        background: COLORS.surface,
        borderBottom: `1px solid ${COLORS.border}`,
        borderRadius: 0,
      }}>
        <div style={{
          maxWidth: BP.xl, margin: '0 auto',
          padding: '0 20px', height: '100%',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: 12,
        }}>
          {/* Logo */}
          <NavLink to="/explore" aria-label="Happiness 홈" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, textDecoration: 'none' }}>
            <Logo variant="black" size={22} />
          </NavLink>

          {/* Nav */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: 2, flex: 1, justifyContent: 'center' }}>
            {NAV_ITEMS.filter(item => !item.auth || user?.id).map((item) => {
              const { to, label, badge } = item;
              // 업무 배지 = 새 문의 + 응답 대기 약속 (기존 폴링 값 합산)
              const badgeCount = badge === 'workspace' ? unreadCount + pendingMeets : badge === 'gatherings' ? gatheringNotifCount : 0;
              return (
                <NavLink
                  key={to} to={to}
                  className={({ isActive }) => `nav-link${isMenuActive(item, pathname, isActive) ? ' active' : ''}`}
                >
                  {label}
                  {badge && badgeCount > 0 && (
                    <span key={badgeCount} className="ui-badge-pop" style={{
                      background: COLORS.dangerDark, color: '#fff',
                      fontSize: 9, fontWeight: 800,
                      minWidth: 15, height: 15, borderRadius: 99,
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      padding: '0 4px',
                    }}>{badgeCount > 99 ? '99+' : badgeCount}</span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* 올리기 — 메뉴가 아니라 행동이라 버튼으로 */}
          {user?.id && (
            <button type="button" onClick={pickPhotos} className="upload-btn" style={{
              display: 'inline-flex', alignItems: 'center', gap: 4, height: 34, padding: '0 14px', borderRadius: 10,
              background: COLORS.primary, color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'none', flexShrink: 0, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
            }}>＋ 올리기</button>
          )}

          {!user?.id ? (
            <NavLink to="/login" className="login-btn" style={{
              display: 'inline-flex', alignItems: 'center', height: 34, padding: '0 14px', borderRadius: 10, flexShrink: 0,
              border: `1px solid ${COLORS.border}`, color: COLORS.text, fontSize: 13, fontWeight: 700, textDecoration: 'none',
            }}>로그인</NavLink>
          ) : (
          /* Avatar dropdown */
          <div ref={dropdownRef} style={{ position: 'relative', flexShrink: 0 }}>
            <button
              className="avatar-btn"
              onClick={() => setDropdownOpen(v => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 0 }}
              aria-label="사용자 메뉴"
            >
              <div style={{
                width: 32, height: 32, borderRadius: '50%',
                background: user?.avatarUrl
                  ? 'transparent'
                  : COLORS.primary,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 700, color: '#fff',
                overflow: 'hidden', flexShrink: 0,
                border: `1.5px solid ${dropdownOpen ? COLORS.primary : COLORS.border}`,
                boxShadow: dropdownOpen ? `0 0 0 3px ${COLORS.primaryLight}` : 'none',
                transition: 'border-color 0.15s, box-shadow 0.15s',
              }}>
                {user?.avatarUrl
                  ? <img src={user.avatarUrl} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : (user?.name || user?.email || '?').charAt(0).toUpperCase()
                }
              </div>
            </button>

            {dropdownOpen && (
              <div style={{
                position: 'absolute', top: 'calc(100% + 10px)', right: 0,
                background: COLORS.surface,
                border: `1px solid ${COLORS.border}`,
                borderRadius: 16,
                minWidth: 210, zIndex: 300,
                overflow: 'hidden',
                boxShadow: '0 16px 48px rgba(0,0,0,0.16)',
                animation: `fadeInUp 0.28s ${SPRING} both`,
              }}>
                <div style={{
                  padding: '14px 16px',
                  borderBottom: `1px solid ${COLORS.border}`,
                }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>{user?.name || '사용자'}</div>
                  {user?.profileName && (
                    <div style={{ fontSize: 11, color: COLORS.textMuted, marginTop: 2 }}>@{user.profileName}</div>
                  )}
                </div>
                <button
                  onClick={() => { navigate('/profile'); setDropdownOpen(false); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 9,
                    width: '100%', padding: '11px 16px',
                    fontSize: 14, color: COLORS.textSecondary, textAlign: 'left',
                    transition: 'background 0.12s, color 0.12s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = COLORS.surfaceDim; e.currentTarget.style.color = COLORS.text; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = COLORS.textSecondary; }}
                >
                  <span>◎</span> 프로필 보기
                </button>
                {user?.profileName && (
                  <button
                    onClick={() => { navigate(`/portfolio/${user.profileName}`); setDropdownOpen(false); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 9,
                      width: '100%', padding: '11px 16px',
                      fontSize: 14, color: COLORS.textSecondary, textAlign: 'left',
                      transition: 'background 0.12s, color 0.12s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = COLORS.surfaceDim; e.currentTarget.style.color = COLORS.text; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = COLORS.textSecondary; }}
                  >
                    내 포트폴리오 보기
                  </button>
                )}
                {user?.profileName && (
                  <button
                    onClick={() => { window.location.assign(`/exhibit/${encodeURIComponent(user.profileName)}`); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 9,
                      width: '100%', padding: '11px 16px',
                      fontSize: 14, color: COLORS.textSecondary, textAlign: 'left',
                      transition: 'background 0.12s, color 0.12s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = COLORS.surfaceDim; e.currentTarget.style.color = COLORS.text; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = COLORS.textSecondary; }}
                  >
                    TV에 전시하기
                  </button>
                )}
                <button
                  onClick={() => { navigate('/install'); setDropdownOpen(false); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 9,
                    width: '100%', padding: '11px 16px',
                    fontSize: 14, color: COLORS.textSecondary, textAlign: 'left',
                    transition: 'background 0.12s, color 0.12s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = COLORS.surfaceDim; e.currentTarget.style.color = COLORS.text; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = COLORS.textSecondary; }}
                >
                  앱으로 설치하기
                </button>
                <div style={{ height: 1, background: COLORS.border, margin: '4px 0' }} />
                <button
                  onClick={handleLogout}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 9,
                    width: '100%', padding: '11px 16px',
                    fontSize: 14, color: COLORS.dangerText, textAlign: 'left',
                    transition: 'background 0.12s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = COLORS.dangerTonal; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span>🚪</span> 로그아웃
                </button>
              </div>
            )}
          </div>
          )}
        </div>
      </header>

      {/* ── Mobile Bottom Nav ────────────────────────────────────── */}
      <BottomNav
        onAction={pickPhotos}
        items={visibleItems(BOTTOM_NAV_ITEMS, !!user?.id)}
        badges={{ workspace: unreadCount + pendingMeets, gatherings: gatheringNotifCount }}
        pathname={pathname}
        user={user}
      />
    </>
  );
}

/**
 * 모바일 하단 탭 — 아이콘 + 짧은 글자(DESIGN_PROMPT_bottom-nav-icons.md → 2026-12-05 처음 온 사람이 눌러 보지 않아도 알도록 글자 추가,
 * DESIGN_PROMPT_first-steps.md). 항목·배지는 navConfig에서 오므로 탭 수가 바뀌어도 이 코드는 그대로다.
 */
const BAR = COLORS.text; // 하단 바: 단색 다크 알약(blur 없음 — Toss 플랫 규칙)

function TabAvatar({ user, active }: { user?: any; active?: any }) {
  const [broken, setBroken] = useState(false);
  const initial = (user?.name || user?.profileName || '?').trim().charAt(0).toUpperCase();
  return (
    <span style={{
      width: 26, height: 26, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: COLORS.primary, color: '#fff', fontSize: 12, fontWeight: 800,
      boxShadow: active ? `0 0 0 2px ${BAR}, 0 0 0 4px #fff` : '0 0 0 1.5px rgba(255,255,255,0.35)',
      transition: 'box-shadow 0.2s ease-out',
    }}>
      {user?.avatarUrl && !broken
        ? <img src={user.avatarUrl} alt="" onError={() => setBroken(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : initial}
    </span>
  );
}

function BottomNav({ items, badges, pathname, user, onAction }: { items?: any; badges?: any; pathname?: any; user?: any; onAction?: () => void }) {
  const tabs = items.filter(i => !i.isCenter);
  const action = items.find(i => i.isCenter);
  return (
    <nav className="h-mobile" aria-label="주요 메뉴" style={{
      position: 'fixed', left: 12, right: 12, zIndex: 200,
      bottom: 'calc(10px + env(safe-area-inset-bottom))',
      display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'none',
    }}>
      <style>{`
        .bn-tab { transition: transform 0.12s ease-out; -webkit-tap-highlight-color: transparent; pointer-events: auto; }
        .bn-tab:active { transform: scale(0.92); }
        .bn-tab:focus-visible { outline: 2px solid #fff; outline-offset: -2px; border-radius: 999px; }
        .bn-cap { transition: background-color 0.2s ease-out; }
        @media (prefers-reduced-motion: reduce) { .bn-tab, .bn-cap { transition: none; } }
      `}</style>
      <div style={{
        flex: 1, height: 64, minWidth: 0, pointerEvents: 'auto',
        background: BAR, borderRadius: 999,
        boxShadow: '0 8px 28px rgba(0,0,0,0.18)',
        display: 'flex', alignItems: 'center', padding: '0 6px',
      }}>
        {tabs.map((item) => {
          const { to, label, icon, badge, avatar } = item;
          const count = badge ? badges[badge] || 0 : 0;
          const name = count > 0 ? `${label}, 새 알림 ${count}건` : label;
          // NavLink와 같은 규칙(경로 또는 그 하위) + 업무처럼 여러 화면을 묶은 탭은 match 목록으로 판정
          const isActive = isMenuActive(item, pathname, pathname === to || pathname.startsWith(`${to}/`));
          return (
            <Link
              key={to} to={to} className="bn-tab" aria-label={name} title={label} aria-current={isActive ? 'page' : undefined}
              style={{ flex: 1, minWidth: 48, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}
            >
              {/* Instagram처럼 활성 탭만 둥근 캡슐 배경 */}
              <span className="bn-cap" style={{
                position: 'relative', width: 62, height: 52, borderRadius: 18, gap: 3,
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                background: isActive ? 'rgba(255,255,255,0.12)' : 'transparent',
                color: isActive ? '#fff' : 'rgba(255,255,255,0.62)',
              }}>
                {avatar && user?.id
                  ? <TabAvatar user={user} active={isActive} />
                  : <NavIcon name={icon} size={22} active={isActive} cut={BAR} />}
                <span aria-hidden="true" style={{ fontSize: 10.5, fontWeight: isActive ? 700 : 500, lineHeight: 1, whiteSpace: 'nowrap', letterSpacing: '-0.2px' }}>{label}</span>
                {count > 0 && (
                  <span key={count} className="ui-badge-pop" aria-hidden="true" style={{
                    position: 'absolute', top: 2, right: 10, minWidth: 14, height: 14, padding: '0 3px', borderRadius: 99,
                    background: COLORS.dangerDark, color: '#fff', fontSize: 9, fontWeight: 800, border: `2px solid ${BAR}`,
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'content-box', lineHeight: 1,
                  }}>{count > 99 ? '99+' : count}</span>
                )}
              </span>
            </Link>
          );
        })}
      </div>
      {/* Cosmos의 검색 원처럼 주요 행동은 알약 밖 별도 원 */}
      {action && (
        <button type="button" onClick={onAction} className="bn-tab" aria-label={action.label} title={action.label} style={{
          width: 56, height: 56, borderRadius: '50%', flexShrink: 0, textDecoration: 'none', border: 'none', cursor: 'pointer', padding: 0,
          background: COLORS.primary, color: '#fff', boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <NavIcon name={action.icon} size={26} />
        </button>
      )}
    </nav>
  );
}
