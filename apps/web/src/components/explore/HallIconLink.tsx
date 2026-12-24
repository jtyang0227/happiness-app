import React from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import NavIcon from '../layout/NavIcon';

/** 노들섬 전시장 입구 — 사용자 결정(2026-12-24)으로 아이콘만. 엔진이 다른 화면과 겹쳐 켜지지 않게 페이지를 새로 연다 */
export default function HallIconLink() {
  return (
    <Link to="/exhibitions/hall" reloadDocument className="hall-icon" aria-label="노들섬 전시장" title="노들섬 전시장" style={{
      width: 44, height: 44, borderRadius: 999, flexShrink: 0, color: COLORS.text,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <style>{`
        .hall-icon { background: ${COLORS.fill}; }
        .hall-icon:hover { background: ${COLORS.border}; }
        .hall-icon:focus-visible { outline: 3px solid ${COLORS.primary}; outline-offset: 3px; }
      `}</style>
      <NavIcon name="hall" size={22} />
    </Link>
  );
}
