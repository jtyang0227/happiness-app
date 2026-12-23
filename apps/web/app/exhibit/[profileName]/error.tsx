'use client';

import { useEffect } from 'react';
import { COLORS } from '../../../src/constants/colors';

/** 손댈 사람이 없는 화면이라 오류가 나면 10초 뒤 스스로 다시 연다 */
export default function ExhibitError({ error }: { error: Error }) {
  useEffect(() => {
    reportError(error);
    const t = setTimeout(() => window.location.reload(), 10000);
    return () => clearTimeout(t);
  }, [error]);
  return (
    <p role="alert" style={{ margin: 0, minHeight: 'var(--app-vh)', display: 'grid', placeItems: 'center', background: COLORS.darkBg, color: COLORS.darkText, fontSize: 18 }}>
      잠시 후 다시 엽니다
    </p>
  );
}
