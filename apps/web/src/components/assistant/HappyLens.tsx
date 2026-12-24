import React from 'react';

/**
 * 렌즈 해피 — 앱 길잡이 해피의 얼굴(2026-12-24 사용자 선택, DESIGN_PROMPT_happy-app-guide.md 2차).
 * 카메라 렌즈 안에 웃는 얼굴. 우리가 새로 그린 그림이다(다른 캐릭터를 따라 그리지 않는다).
 * 검정·흰색만 써서 어떤 화면에도 붙는다. 장식이므로 aria-hidden — 이름은 감싼 버튼이 말한다.
 */
export default function HappyLens({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false" style={{ display: 'block' }}>
      <circle cx="24" cy="24" r="20" fill="#111111" />
      <circle cx="24" cy="24" r="14.5" fill="#2E2E2E" stroke="#555555" strokeWidth="1.5" />
      <path d="M14 17 A13 13 0 0 1 20 11.5" stroke="#8A8A8A" strokeWidth="2" fill="none" strokeLinecap="round" />
      <ellipse cx="19.5" cy="23" rx="2.2" ry="3" fill="#FFFFFF" />
      <ellipse cx="28.5" cy="23" rx="2.2" ry="3" fill="#FFFFFF" />
      <path d="M20.5 29.5 Q24 32.5 27.5 29.5" stroke="#FFFFFF" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="37" cy="11" r="3" fill="#FFFFFF" stroke="#111111" strokeWidth="1.5" />
    </svg>
  );
}
