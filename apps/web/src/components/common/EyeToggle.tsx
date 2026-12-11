import React from 'react';
import { COLORS } from '../../constants/colors';

/**
 * 비밀번호 입력란 오른쪽 안에 두는 보이기/숨기기 버튼.
 * 부모는 position: relative, 입력란은 paddingRight 44 이상.
 * 아이콘은 누르면 일어날 일: 숨김 상태 = 눈, 보이는 상태 = 빗금 눈. 선 아이콘(SVG)이라 활성 색을 줄 수 있고, 이름은 aria-label + aria-pressed로 알린다.
 */
export default function EyeToggle({ shown, onClick, color = COLORS.textMuted }: { shown?: boolean; onClick?: () => void; color?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={shown ? '비밀번호 숨기기' : '비밀번호 보기'}
      aria-pressed={!!shown}
      title={shown ? '비밀번호 숨기기' : '비밀번호 보기'}
      style={{
        position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
        width: 36, height: 36, borderRadius: 8, border: 'none',
        background: 'transparent', cursor: 'pointer', padding: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center', color,
      }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {shown ? <line x1="3" y1="3" x2="21" y2="21" /> : null}
      </svg>
    </button>
  );
}
