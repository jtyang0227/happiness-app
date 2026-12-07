import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import Button from '../components/common/Button';
import { canPromptInstall, detectPlatform, isInstalled, isIosNonSafari, promptInstall, subscribeInstall } from '../utils/pwa';

/**
 * 앱 설치 안내 — /install (공개). 스토어 없이 휴대폰 홈 화면에 Happiness를 설치하는 방법.
 * 안드로이드·PC 크롬은 "설치" 버튼 한 번, 아이폰은 Safari 공유 메뉴 › 홈 화면에 추가.
 */
const STEPS = {
  ios: [
    'Safari로 happiness.io.kr 을 엽니다. (카카오톡·인스타 안에서 열었다면 오른쪽 아래 메뉴 › "Safari로 열기")',
    '아래쪽 가운데 공유 버튼(네모에서 위로 향한 화살표)을 누릅니다.',
    '목록을 내려 "홈 화면에 추가"를 누르고, 오른쪽 위 "추가"를 누릅니다.',
    '홈 화면의 Happiness 아이콘으로 열면 주소창 없이 앱처럼 열립니다.',
  ],
  android: [
    '크롬으로 happiness.io.kr 을 엽니다.',
    '위의 "홈 화면에 설치" 버튼을 누릅니다. 버튼이 없으면 오른쪽 위 ⋮ 메뉴 › "앱 설치" 또는 "홈 화면에 추가"를 누릅니다.',
    '홈 화면·앱 목록의 Happiness 아이콘으로 엽니다.',
  ],
  desktop: [
    '크롬·엣지로 happiness.io.kr 을 엽니다.',
    '위의 "설치" 버튼을 누르거나, 주소창 오른쪽의 설치 아이콘(모니터에 화살표)을 누릅니다.',
  ],
};

export default function InstallPage() {
  const platform = detectPlatform();
  const [installable, setInstallable] = useState(canPromptInstall());
  const [installed, setInstalled] = useState(isInstalled());
  useEffect(() => subscribeInstall(() => setInstallable(canPromptInstall())), []);
  useEffect(() => {
    const prev = document.title;
    document.title = '앱 설치 — Happiness';
    return () => { document.title = prev; };
  }, []);

  const onInstall = async () => { if (await promptInstall()) setInstalled(true); };

  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '32px 20px 64px' }}>
      <img src="/icons/icon-192.png" alt="" width={72} height={72} style={{ borderRadius: 18, display: 'block', marginBottom: 16 }} />
      <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: COLORS.text, wordBreak: 'keep-all' }}>Happiness를 홈 화면에 설치하기</h1>
      <p style={{ margin: '8px 0 24px', fontSize: 15, lineHeight: 1.7, color: COLORS.textSecondary, wordBreak: 'keep-all' }}>
        앱 스토어 없이 무료로 설치돼요. 설치하면 아이콘으로 바로 열리고, 주소창 없이 전체 화면으로 쓸 수 있어요.
      </p>

      {installed ? (
        <p role="status" style={{ padding: '14px 16px', borderRadius: 12, background: COLORS.successTonal, color: COLORS.successText, fontSize: 15, fontWeight: 600 }}>
          이미 설치된 앱으로 열려 있어요.
        </p>
      ) : (
        <>
          {installable && (
            <Button size="lg" fullWidth onClick={onInstall} style={{ marginBottom: 24 }}>
              {platform === 'desktop' ? '설치' : '홈 화면에 설치'}
            </Button>
          )}
          {platform === 'ios' && isIosNonSafari() && (
            <p style={{ padding: '12px 14px', borderRadius: 12, background: COLORS.fill, fontSize: 14, lineHeight: 1.6, color: COLORS.text, marginBottom: 20, wordBreak: 'keep-all' }}>
              지금 브라우저에서는 설치 메뉴가 없을 수 있어요. 먼저 Safari로 열어 주세요.
            </p>
          )}
          <h2 style={{ fontSize: 16, fontWeight: 700, color: COLORS.text, margin: '0 0 10px' }}>
            {platform === 'ios' ? '아이폰·아이패드' : platform === 'android' ? '안드로이드' : '컴퓨터'}에서 설치하는 법
          </h2>
          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 15, lineHeight: 1.8, color: COLORS.textSecondary, wordBreak: 'keep-all' }}>
            {STEPS[platform].map(s => <li key={s} style={{ marginBottom: 6 }}>{s}</li>)}
          </ol>
        </>
      )}

      <p style={{ marginTop: 32, fontSize: 13, color: COLORS.textMuted }}>
        <Link to="/explore" style={{ color: COLORS.textMuted }}>둘러보기로 돌아가기</Link>
        {' · '}<Link to="/privacy" style={{ color: COLORS.textMuted }}>개인정보처리방침</Link>
      </p>
    </div>
  );
}
