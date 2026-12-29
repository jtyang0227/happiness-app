import React, { useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import ExhibitionWall from '../components/explore/ExhibitionWall';
import { morph } from '../utils/morph';

/**
 * 전시 모드 (/, 공개) — happiness.io.kr로 들어오면 로그인 여부와 상관없이 화면 가득 전시가 먼저 보인다 (2026-12-23 사용자 요청).
 * "해피니스 둘러보기"를 누르거나 PC에서 아래로 굴리면 둘러보기(/explore)로 넘어간다.
 */
const SCROLL_OUT = 160;

export default function ShowPage() {
  const navigate = useNavigate();
  const leave = useCallback(() => morph(() => navigate('/explore')), [navigate]);

  useEffect(() => {
    let sum = 0;
    const onWheel = (e: WheelEvent) => {
      // 확대(Ctrl+휠)와 사진 창 안의 스크롤은 빼고, 벽 위에서 굴린 것만 센다
      if (e.ctrlKey || !(e.target as HTMLElement)?.closest?.('.xw-rest')) return;
      sum = Math.max(0, sum + e.deltaY);
      if (sum > SCROLL_OUT) leave();
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, [leave]);

  return (
    <>
      <h1 className="sr-only">해피니스, 만지면 반응하는 사진 벽</h1>
      <ExhibitionWall full onLeave={leave} />
    </>
  );
}
