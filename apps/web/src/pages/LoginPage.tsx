import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { COLORS } from '../constants/colors';
import Logo from '../components/common/Logo';
import { photoApi } from '../services/api';
import { toast } from '../utils/toast';
import EyeToggle from '../components/common/EyeToggle';
import { googleClientId, startGoogleLogin } from '../utils/googleOAuth';
import { LoadingSpinner } from '../components/common/Button';
import { shakeField, shakeFirstInvalid } from '../utils/shake';
import { isSafeInternalPath } from '../utils/safeUrl';

const EMAIL_RE = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

export default function LoginPage() {
  const { login }             = useAuth();
  const navigate              = useNavigate();
  const location              = useLocation();
  // 하던 곳 — 페이지를 새로 열며 오는 전시장은 주소(?next=)로 알려 준다(새로 열면 history state가 지워진다)
  const from                  = location.state?.from || { pathname: new URLSearchParams(location.search).get('next') || '' };
  const [form, setForm]       = useState({ email: '', password: '' });
  const [showPw, setShowPw]   = useState(false);
  const [errors, setErrors]   = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const [apiErr, setApiErr]   = useState('');
  // 잠김(429)·잠기기 직전이면 오류 아래에 "비밀번호 찾기"를 크게 보여 준다 — 재설정하면 잠금도 풀린다
  const [showReset, setShowReset] = useState(false);
  // 왼쪽 모자이크 프레임 3개에 최근 공개 사진을 채운다(예전엔 빈 회색 상자만 보였다). 실패하면 빈 프레임 그대로.
  const [covers, setCovers]   = useState([]);
  useEffect(() => {
    let alive = true;
    photoApi.search({ page: 0, size: 3 })
      .then(res => { if (alive) setCovers((res?.data || []).map(p => p.thumbnailUrl || p.imageUrl).filter(Boolean)); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const frameImg = (i): React.CSSProperties => covers[i]
    ? { backgroundImage: `url("${covers[i]}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : null;

  const validate = () => {
    const e: Record<string, any> = {};
    if (!form.email.trim())              e.email    = '이메일을 입력해주세요.';
    else if (!EMAIL_RE.test(form.email)) e.email    = '올바른 이메일 형식이 아닙니다.';
    if (!form.password)                  e.password = '비밀번호를 입력해주세요.';
    return e;
  };

  const handleChange = ({ target: { name, value } }: { target?: any }) => {
    setForm(p => ({ ...p, [name]: value }));
    setErrors(p => ({ ...p, [name]: '' }));
    setApiErr('');
    setShowReset(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length) { setErrors(errs); shakeFirstInvalid(e.currentTarget); return; }
    setLoading(true);
    try {
      await login(form.email, form.password);
      // 로그인이 필요해 넘어왔으면 하던 곳으로 돌아간다(같은 사이트 경로만)
      navigate(safeReturnPath(from), { replace: true });
    } catch (err) {
      setApiErr(err.message || '로그인에 실패했습니다.');
      shakeField('login-password');
      setShowReset(err.status === 429 || /번 더 틀리면/.test(err.message || ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <style>{`
        @keyframes lp-fadeup {
          from { opacity: 0; transform: translateY(18px); }
          to   { opacity: 1; transform: translateY(0); }
        }

        /* ── Root split layout ── */
        .lp-root {
          display: flex;
          min-height: var(--app-vh);
        }

        /* ── Brand panel (left) ── */
        .lp-brand {
          width: 46%;
          flex-shrink: 0;
          background: ${COLORS.darkBg};
        }
        .lp-brand-desktop {
          display: flex;
          flex-direction: column;
          min-height: var(--app-vh);
          padding: 48px 40px;
        }
        .lp-brand-mobile {
          display: none;
        }

        /* ── Form panel (right) ── */
        .lp-form-panel {
          flex: 1;
          background: ${COLORS.surface};
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 48px 40px;
        }
        .lp-form-inner {
          width: 100%;
          max-width: 380px;
          animation: lp-fadeup 0.4s ease both;
        }

        /* ── Input focus state ── */
        .lp-input:focus {
          border-color: ${COLORS.primary} !important;
          outline: none;
          box-shadow: 0 0 0 3px ${COLORS.primaryLight} !important;
        }

        /* ── Mobile breakpoint ── */
        @media (max-width: 767px) {
          .lp-root { flex-direction: column; }
          .lp-brand { width: 100%; }
          .lp-brand-desktop { display: none; }
          .lp-brand-mobile {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 22px 24px;
          }
          .lp-form-panel {
            align-items: flex-start;
            padding: 32px 24px 48px;
          }
        }
      `}</style>

      <div className="lp-root">

        {/* ══════════════════════════════════════
            브랜드 패널 — 왼쪽 (데스크탑 전용)
        ══════════════════════════════════════ */}
        <div className="lp-brand">

          {/* 데스크탑: 모자이크 + 브랜드 텍스트 */}
          <div className="lp-brand-desktop">
            {/* 포토 프레임 모자이크 */}
            <div style={{ flex: 1, position: 'relative', minHeight: 200 }}>
              {/* 프레임 A — 왼쪽 tall */}
              <div style={{
                position: 'absolute',
                top: 0, left: 0,
                width: '51%',
                bottom: 48,
                background: COLORS.darkSurface,
                borderRadius: 10,
                border: `1px solid ${COLORS.darkBorder}`,
                ...frameImg(0),
              }} />
              {/* 프레임 B — 오른쪽 상단 */}
              <div style={{
                position: 'absolute',
                top: 0, right: 0,
                width: '44%',
                height: '55%',
                background: COLORS.darkElevated,
                borderRadius: 10,
                border: `1px solid ${COLORS.darkBorder}`,
                ...frameImg(1),
              }} />
              {/* 프레임 C — 오른쪽 하단 */}
              <div style={{
                position: 'absolute',
                bottom: 0, right: 0,
                width: '44%',
                height: '40%',
                background: COLORS.darkSurface,
                borderRadius: 10,
                border: `1px solid ${COLORS.darkBorder}`,
                ...frameImg(2),
              }} />
              {/* Primary 액센트 라인 */}
              <div style={{
                position: 'absolute',
                bottom: 16,
                left: 0,
                width: '38%',
                height: 3,
                background: COLORS.darkAccent,
                borderRadius: 2,
              }} />
            </div>

            {/* 브랜드 텍스트 */}
            <div>
              <div style={{ marginBottom: 16 }}>
                <Logo variant="white" size={30} />
              </div>
              <div style={{
                color: COLORS.darkText,
                fontSize: 30,
                fontWeight: 800,
                letterSpacing: '-0.8px',
                lineHeight: 1.2,
                marginBottom: 14,
              }}>
                Happiness
              </div>
              <div style={{
                color: COLORS.darkTextSub,
                fontSize: 14,
                fontWeight: 400,
                lineHeight: 1.7,
              }}>
                사진으로 말하는 포트폴리오.<br />
                당신의 작품을 세상과 나누세요.
              </div>
            </div>
          </div>

          {/* 모바일: compact 헤더 */}
          <div className="lp-brand-mobile">
            <Logo variant="white" size={26} />
            <span style={{
              color: COLORS.darkText,
              fontSize: 18,
              fontWeight: 800,
              letterSpacing: '-0.4px',
            }}>
              Happiness
            </span>
          </div>
        </div>

        {/* ══════════════════════════════════════
            폼 패널 — 오른쪽
        ══════════════════════════════════════ */}
        <div className="lp-form-panel">
          <div className="lp-form-inner">

            <h2 style={{
              color: COLORS.text,
              fontSize: 26,
              fontWeight: 800,
              letterSpacing: '-0.6px',
              marginBottom: 6,
            }}>
              로그인
            </h2>
            <p style={{
              color: COLORS.textMuted,
              fontSize: 14,
              marginBottom: 28,
              lineHeight: 1.5,
            }}>
              계속하려면 로그인해주세요.
            </p>

            {/* API 에러 배너 */}
            {apiErr && (
              <div role="alert" style={{
                background: COLORS.dangerTonal,
                border: `1px solid ${COLORS.danger}`,
                borderRadius: 10,
                padding: '11px 14px',
                color: COLORS.dangerDark,
                fontSize: 13,
                marginBottom: 20,
                lineHeight: 1.45,
              }}>
                {apiErr}
                {showReset && (
                  <div style={{ marginTop: 8 }}>
                    비밀번호가 기억나지 않으면{' '}
                    <Link
                      to="/find-account?tab=password"
                      state={{ email: form.email.trim() }}
                      style={{ color: COLORS.dangerText, fontWeight: 700, textDecoration: 'underline' }}
                    >
                      비밀번호 찾기
                    </Link>
                    로 새로 정하세요. 바꾸면 바로 로그인할 수 있어요.
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate>
              <Field label="이메일" error={errors.email}>
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="your@email.com"
                  autoComplete="email"
                  aria-invalid={!!errors.email || undefined}
                  className="lp-input"
                  style={inputStyle(!!errors.email)}
                />
              </Field>
              <Field label="비밀번호" error={errors.password}>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPw ? 'text' : 'password'}
                    name="password"
                    value={form.password}
                    onChange={handleChange}
                    placeholder="••••••••"
                    id="login-password"
                    autoComplete="current-password"
                    aria-invalid={!!errors.password || undefined}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="lp-input"
                    style={{ ...inputStyle(!!errors.password), paddingRight: 46 }}
                  />
                  <EyeToggle shown={showPw} onClick={() => setShowPw(v => !v)} />
                </div>
              </Field>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, margin: '-4px 0 14px', fontSize: 12.5 }}>
                <Link to="/find-account" style={{ color: COLORS.textMuted }}>아이디 찾기</Link>
                <span aria-hidden="true" style={{ color: COLORS.textHint }}>·</span>
                <Link to="/find-account?tab=password" style={{ color: COLORS.textMuted }}>비밀번호 찾기</Link>
              </div>

              <PrimaryBtn type="submit" loading={loading}>
                {loading ? '로그인 중' : '로그인'}
              </PrimaryBtn>
            </form>

            {/* Google 로그인 — 빌드에 REACT_APP_GOOGLE_CLIENT_ID가 있을 때만 보인다(없으면 누를 수 없는 버튼이 생기므로) */}
            {googleClientId() && (
              <>
                <Divider label="또는" />
                <GoogleBtn onClick={() => startGoogleLogin(safeReturnPath(from))} />
              </>
            )}

            {/* 간편 로그인(카카오·네이버·Apple) — OAuth 앱 키 발급 전까지 비활성화. 다시 켤 때 utils/oauthState의 newOAuthState를 import
            <Divider label="간편 로그인" />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <SocialBtn bg="#FEE500" color="rgba(0,0,0,0.85)" icon="💬" label="카카오로 계속하기"
                onClick={() => {
                  const key = process.env.REACT_APP_KAKAO_APP_KEY;
                  const uri = process.env.REACT_APP_KAKAO_REDIRECT_URI || `${window.location.origin}/oauth/kakao/callback`;
                  if (!key) { toast('카카오 앱 키가 설정되지 않았습니다.', { kind: 'error' }); return; }
                  const state = newOAuthState('kakao');
                  window.location.href = `https://kauth.kakao.com/oauth/authorize?client_id=${key}&redirect_uri=${encodeURIComponent(uri)}&response_type=code&state=${state}`;
                }}
              />
              <SocialBtn bg="#03C75A" color="#fff" icon="N" label="네이버로 계속하기"
                iconStyle={{ fontWeight: 900, fontSize: 15 }}
                onClick={() => {
                  const id  = process.env.REACT_APP_NAVER_CLIENT_ID;
                  const uri = process.env.REACT_APP_NAVER_REDIRECT_URI || `${window.location.origin}/oauth/naver/callback`;
                  if (!id) { toast('네이버 클라이언트 ID가 설정되지 않았습니다.', { kind: 'error' }); return; }
                  const state = newOAuthState('naver');
                  window.location.href = `https://nid.naver.com/oauth2.0/authorize?client_id=${id}&redirect_uri=${encodeURIComponent(uri)}&response_type=code&state=${state}`;
                }}
              />
              <SocialBtn bg="#000" color="#fff" icon="⬡" label="Apple로 계속하기"
                iconStyle={{ fontSize: 17 }}
                onClick={() => {
                  const id  = process.env.REACT_APP_APPLE_CLIENT_ID;
                  const uri = process.env.REACT_APP_APPLE_REDIRECT_URI;
                  if (!id || !uri) { toast('Apple 로그인이 설정되지 않았습니다.', { kind: 'error' }); return; }
                  const state = Math.random().toString(36).slice(2);
                  window.location.href = `https://appleid.apple.com/auth/authorize?client_id=${id}&redirect_uri=${encodeURIComponent(uri)}&response_type=code%20id_token&scope=name%20email&response_mode=form_post&state=${state}`;
                }}
              />
            </div>
            */}

            <div style={{
              marginTop: 24,
              textAlign: 'center',
              color: COLORS.textMuted,
              fontSize: 13,
            }}>
              계정이 없으신가요?{' '}
              <Link to="/signup" state={{ from }} style={{ color: COLORS.primary, fontWeight: 700 }}>
                회원가입
              </Link>
            </div>
            {/* 로그인 화면엔 메뉴가 없어 막다른 길이었다 — 공개 둘러보기로 돌아갈 길 */}
            <div style={{ marginTop: 14, textAlign: 'center' }}>
              <Link to="/explore" style={{ display: 'inline-block', padding: '10px 8px', color: COLORS.textSecondary, fontSize: 13, fontWeight: 600 }}>
                로그인 없이 둘러보기 →
              </Link>
            </div>
          </div>
        </div>

      </div>
    </>
  );
}

/* ── Sub-components ───────────────────────────────────── */

function Field({ label, error, children }: { label?: any; error?: any; children?: React.ReactNode }) {
  // label이 입력란을 감싸야 스크린리더가 "이메일, 입력란"으로 읽고, 글자를 눌러도 입력란에 포커스가 간다
  return (
    <label style={{ display: 'block', marginBottom: 16 }}>
      <span style={{
        display: 'block',
        color: COLORS.textSecondary,
        fontSize: 12,
        fontWeight: 600,
        marginBottom: 7,
        letterSpacing: '0.04em',
      }}>
        {label}
      </span>
      {children}
      {error && (
        <span role="alert" style={{ display: 'block', color: COLORS.dangerText, fontSize: 12, marginTop: 5 }}>
          {error}
        </span>
      )}
    </label>
  );
}

function inputStyle(hasError): React.CSSProperties {
  return {
    width: '100%',
    padding: '13px 16px',
    borderRadius: 12,
    background: COLORS.surfaceDim,
    border: `1.5px solid ${hasError ? COLORS.danger : COLORS.border}`,
    color: COLORS.text,
    fontSize: 14,
    outline: 'none',
    transition: 'border-color 0.2s, box-shadow 0.2s',
    boxSizing: 'border-box',
  };
}

function PrimaryBtn({ children, loading, type = 'submit' }: { children?: React.ReactNode; loading?: any; type?: 'button' | 'submit' | 'reset' }) {
  return (
    <button
      type={type}
      disabled={loading}
      style={{
        width: '100%',
        padding: '14px',
        borderRadius: 14,
        border: 'none',
        background: COLORS.primary,
        opacity: loading ? 0.85 : 1,
        color: '#fff',
        fontSize: 15,
        fontWeight: 700,
        cursor: loading ? 'not-allowed' : 'pointer',
        transition: 'background 0.15s',
        marginTop: 8,
        letterSpacing: '-0.2px',
      }}
      onMouseEnter={e => { if (!loading) e.currentTarget.style.background = COLORS.primaryDark; }}
      onMouseLeave={e => { if (!loading) e.currentTarget.style.background = COLORS.primary; }}
      aria-busy={loading || undefined}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {loading && <LoadingSpinner />}
        {children}
      </span>
    </button>
  );
}

function Divider({ label }: { label?: any }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '20px 0 16px' }}>
      <div style={{ flex: 1, height: 1, background: COLORS.border }} />
      <span style={{ color: COLORS.textHint, fontSize: 11 }}>{label}</span>
      <div style={{ flex: 1, height: 1, background: COLORS.border }} />
    </div>
  );
}

function SocialBtn({ bg, color, icon, label, onClick, iconStyle = {}, style = {} }: { bg?: any; color?: any; icon?: any; label?: any; onClick?: (...args: any[]) => any; iconStyle?: Record<string, any>; style?: React.CSSProperties }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: '100%',
        padding: '12px',
        borderRadius: 13,
        border: 'none',
        background: bg,
        color,
        fontSize: 14,
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        transition: 'opacity 0.15s',
        cursor: 'pointer',
        ...style,
      }}
      onMouseEnter={e => { e.currentTarget.style.opacity = '0.88'; }}
      onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
    >
      <span style={{ fontSize: 17, lineHeight: 1, ...iconStyle }}>{icon}</span>
      {label}
    </button>
  );
}

/** Google 브랜드 가이드: 흰 바탕 + 테두리 + 4색 G 로고 */
function GoogleBtn({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: '100%', padding: '12px', borderRadius: 14,
        border: `1.5px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
        fontSize: 14.5, fontWeight: 600, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
        transition: 'background 0.15s',
      }}
      onMouseEnter={e => { e.currentTarget.style.background = COLORS.fill; }}
      onMouseLeave={e => { e.currentTarget.style.background = COLORS.surface; }}
    >
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
      </svg>
      Google로 계속하기
    </button>
  );
}

/** ProtectedRoute가 넘긴 from({pathname,search})을 돌아갈 주소로. 바깥 주소·로그인 화면이면 기본(/). */
export function safeReturnPath(from?: { pathname?: string; search?: string } | null) {
  const path = from?.pathname || '';
  if (!isSafeInternalPath(path) || path.startsWith('/login') || path.startsWith('/signup')) return '/';
  return path + (from?.search || '');
}
