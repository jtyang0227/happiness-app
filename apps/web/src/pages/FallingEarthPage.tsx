import React, { useCallback, useEffect, useState } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { openSkyfall } from '../exhibitions/skyfall/visit';
import type { Stage } from '../exhibitions/skyfall/walk';
import { applyPageMeta } from '../utils/pageMeta';

const LINES: Record<Stage, string> = {
  나타남: '나타남 · 호수 위에 또 하나의 지구가 떠 있어요',
  내려옴: '내려옴 · 조금씩, 이쪽으로 가까워져요',
  '머리 위': '머리 위 · 꽃잎과 물방울이 하늘로 끌려 올라가요',
  충돌: '충돌 · 하늘의 지구가 내가 선 땅에 닿아요',
  빛: '빛 · 모든 것이 빛에 덮여요',
};

/**
 * 내려오는 지구 (/exhibitions/falling-earth, 공개) — 걸어서 보는 방. 벚꽃 핀 호숫가에 서면 머리 위의 지구가 내려와 내가 선 지구와 부딪힌다.
 * 그리기·걷기·소리는 exhibitions/skyfall, 화면 틀은 WalkRoom이 맡는다. 기획 PLANNING_falling-earth-room.md.
 */
export default function FallingEarthPage() {
  const [stage, setStage] = useState<Stage>('나타남');

  useEffect(() => applyPageMeta({
    title: '내려오는 지구 | Happiness 전시',
    description: '벚꽃 핀 밤의 호숫가, 머리 위로 또 하나의 지구가 내려오는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  const open = useCallback((host: HTMLElement, onTour: (on: boolean) => void) => openSkyfall(host, onTour, setStage), []);

  return (
    <WalkRoom
      kind="falling-earth"
      title="내려오는 지구"
      lead="벚꽃 핀 밤의 호숫가. 하늘에 또 하나의 지구가 떠 있고, 천천히 이쪽으로 내려와요. 고개를 들어 올려다보세요. 소리를 켜고 들어오세요."
      note="지구 그림은 NASA의 위성 사진이고, 호숫가와 소리는 이 전시를 위해 새로 만들었어요."
      ground="4,8,16"
      open={open}
      caption={LINES[stage]}
      about={{
        label: '전시 이야기',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>내려오는 지구</p>
            <p style={{ margin: '0 0 10px' }}>
              내가 선 지구와 머리 위의 지구, 두 개의 지구가 만나는 96초예요. 처음엔 달처럼 떠 있다가 하늘을 다 덮고, 꽃잎과 호수의 물이 거꾸로 떠올라요.
              두 땅이 닿으면 발밑이 갈라지고, 빛이 걷히면 다시 고요한 호수로 돌아와요. 걸으면 풀이 눕고 떨어진 꽃잎이 일어나요.
            </p>
            <p style={{ margin: '0 0 4px', opacity: 0.8 }}>
              지구의 낮과 밤, 구름 그림: NASA Earth Observatory · Visible Earth. NASA가 이 전시를 후원하거나 보증하는 것은 아니에요.
            </p>
          </>
        ),
      }}
    />
  );
}
