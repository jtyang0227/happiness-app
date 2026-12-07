import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import { canPromptInstall, detectPlatform, isInstalled, promptInstall, subscribeInstall } from '../../utils/pwa';

/**
 * 둘러보기 맨 위 한 줄 "홈 화면에 설치" 안내 — 휴대폰 브라우저에서만, 설치 전이고 닫은 적 없을 때.
 * 안드로이드(설치 신호가 온 경우)는 바로 설치 창, 아이폰은 /install 안내로. 닫으면 이 기기에서 다시 안 보인다.
 */
const KEY = 'install_banner_dismissed';

export default function InstallBanner() {
  const platform = detectPlatform();
  const [installable, setInstallable] = useState(canPromptInstall());
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
  });
  useEffect(() => subscribeInstall(() => setInstallable(canPromptInstall())), []);

  if (hidden || isInstalled() || platform === 'desktop') return null;
  if (platform === 'android' && !installable) return null;   // 설치 신호가 없으면(이미 설치·미지원 브라우저) 띄우지 않는다

  const dismiss = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* 저장 불가 브라우저는 이번만 숨김 */ }
    setHidden(true);
  };

  return (
    <div role="region" aria-label="앱 설치 안내" style={{
      display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 12px', padding: '10px 12px',
      borderRadius: 12, background: COLORS.fill,
    }}>
      <img src="/icons/icon-192.png" alt="" width={32} height={32} style={{ borderRadius: 8, flexShrink: 0 }} />
      <span style={{ flex: 1, fontSize: 14, color: COLORS.text, wordBreak: 'keep-all' }}>홈 화면에 앱으로 설치할 수 있어요</span>
      {platform === 'android' ? (
        <button type="button" onClick={() => { promptInstall().then(ok => { if (ok) setHidden(true); }); }}
          style={{ padding: '7px 12px', borderRadius: 999, background: COLORS.primary, color: '#fff', fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
          설치
        </button>
      ) : (
        <Link to="/install" style={{ padding: '7px 12px', borderRadius: 999, background: COLORS.primary, color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
          방법 보기
        </Link>
      )}
      <button type="button" onClick={dismiss} aria-label="설치 안내 닫기"
        style={{ width: 32, height: 32, border: 'none', background: 'transparent', color: COLORS.textMuted, fontSize: 18, cursor: 'pointer', flexShrink: 0 }}>
        ✕
      </button>
    </div>
  );
}
