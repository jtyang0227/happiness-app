import React, { useEffect } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { openSpringRoom } from '../exhibitions/spring/visit';
import { applyPageMeta } from '../utils/pageMeta';

/**
 * 솟는 물 (/exhibitions/spring-water, 공개) — 걸어서 보는 전시 "숨골"의 첫 방.
 * 그리기·걷기·소리는 exhibitions/spring, 화면 틀은 WalkRoom이 맡는다.
 */
export default function SpringWaterPage() {
  useEffect(() => applyPageMeta({
    title: '솟는 물 | Happiness 전시',
    description: '땅속으로 스민 비가 다시 솟는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  return (
    <WalkRoom
      kind="spring-water"
      title="솟는 물"
      lead="땅속으로 스민 비가 다시 솟는 방. 걸을 때마다 물결이 번져 벽까지 올라요. 소리를 켜고 들어오세요."
      ground="2,11,11"
      open={openSpringRoom}
    />
  );
}
