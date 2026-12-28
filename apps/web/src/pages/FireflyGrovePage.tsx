import React, { useCallback, useEffect, useState } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { openFireflyGrove } from '../exhibitions/firefly/visit';
import { applyPageMeta } from '../utils/pageMeta';

const LINES: Record<string, string> = {
  하나둘: '하나둘 · 반딧불이 저마다 깜빡여요',
  물결: '물결 · 가운데에서 바깥으로 빛이 번져요',
  한꺼번에: '한꺼번에 · 숲이 한 박자로 숨을 쉬어요',
};

/**
 * 반딧불 대숲 (/exhibitions/firefly-grove, 공개) — 걸어서 보는 방. 밤의 대숲에서 반딧불이 저마다 깜빡이다가 한 박자로 모인다.
 * 맨발로 물을 걷는 일본의 몰입형 전시(관람 형식만 참고, PLANNING_japan-media-rooms.md)처럼 얕은 물 위를 걷는다.
 * 그림·음원 파일 없이 모두 이 전시를 위해 만들었다. 그리기·걷기·소리는 exhibitions/firefly, 화면 틀은 WalkRoom이 맡는다.
 */
export default function FireflyGrovePage() {
  const [glow, setGlow] = useState('');

  useEffect(() => applyPageMeta({
    title: '반딧불 대숲 | Happiness 전시',
    description: '밤의 대숲에서 반딧불이 한 박자로 모이는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  const open = useCallback((host: HTMLElement, onTour: (on: boolean) => void) => openFireflyGrove(host, onTour, setGlow), []);

  return (
    <WalkRoom
      kind="firefly-grove"
      title="반딧불 대숲"
      lead="밤의 대숲, 발목까지 오는 얕은 물. 반딧불이 저마다 깜빡이다가 어느 순간 한 박자로 모여요. 가만히 서 있으면 반딧불이 곁으로 모여요. 소리를 켜고 들어오세요."
      note="그림과 소리는 모두 이 전시를 위해 새로 만들었어요."
      ground="3,8,7"
      tip="가만히 서면 반딧불이 다가와요."
      open={open}
      caption={LINES[glow] ?? ''}
      about={{
        label: '전시 이야기',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>반딧불 대숲</p>
            <p style={{ margin: '0 0 10px' }}>
              어떤 반딧불은 수천 마리가 같은 박자로 깜빡여요. 처음엔 제각각이다가, 곁의 빛을 따라 조금씩 박자를 맞추고, 숲 전체가 함께 켜졌다 꺼져요.
              이 방은 그 96초를 되풀이해요. 바닥을 누르거나 걸으면 가까운 반딧불이 먼저 깨어나고, 가만히 서 있으면 하나씩 다가와 곁에서 박자를 맞춰요.
            </p>
            <p style={{ margin: '0 0 4px', opacity: 0.8 }}>
              물 위를 걸으며 빛 속에 들어가는 일본 몰입형 전시의 관람 방식을 참고했어요. 대숲, 빛, 소리는 모두 새로 만들었고 다른 전시의 작품은 쓰지 않았어요.
            </p>
          </>
        ),
      }}
    />
  );
}
