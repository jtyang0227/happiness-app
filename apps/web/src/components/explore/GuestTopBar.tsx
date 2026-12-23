import React from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';

/** 로그인 전 휴대폰 첫 화면 맨 위 — 휴대폰에는 위 메뉴가 없어서 이름과 로그인만 둔다 */
export default function GuestTopBar() {
  return (
    <div className="gt-bar" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px' }}>
      <style>{`
        .gt-bar { display: none; }
        @media (max-width: 767px) { .gt-bar { display: flex; } }
      `}</style>
      <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, letterSpacing: '-0.3px' }}>Happiness</div>
      <Link to="/login" style={{
        minHeight: 36, padding: '0 14px', borderRadius: 999, background: COLORS.fill, color: COLORS.text,
        fontSize: 13, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
      }}>로그인</Link>
    </div>
  );
}
