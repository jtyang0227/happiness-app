import React, { useState } from 'react';
import { adminCall } from '../utils/typedApi';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
// CRA의 이미지 import(빌드 후 URL)를 Next 정적 파일 경로로 — public/assets/logo.png
const logo = '/assets/logo.png';
const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [idleNotice] = useState(() => new URLSearchParams(window.location.search).get('reason') === 'idle');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await adminCall('POST /auth/login', { body: { email, password } });
      login({ memberId: res.memberId, name: res.name, email: res.email, authority: res.authority }, res.token);
      navigate('/');
    } catch (err) {
      setError(err.message || '로그인에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo"><img src={logo} alt="hapis" className="login-logo-img" /></div>
        <h1 className="sr-only">hapis Admin</h1>
        <p className="login-subtitle">관리자 계정으로 로그인하세요</p>
        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label>이메일</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="admin@happiness.dev" required />
          </div>
          <div className="form-group">
            <label>비밀번호</label>
            <div className="password-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 표시'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
          {idleNotice && !error && <div className="login-notice" role="status">30분 동안 사용하지 않아 안전을 위해 로그아웃되었습니다.</div>}
          {error && <div className="login-error" role="alert" aria-live="polite">{error}</div>}
          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? '로그인 중...' : '로그인'}
          </button>
        </form>
        {process.env.NODE_ENV === 'development' && (
          <p className="login-hint">개발용 계정: admin@happiness.dev / Admin123!</p>
        )}
      </div>
    </div>
  );
};

export default LoginPage;
