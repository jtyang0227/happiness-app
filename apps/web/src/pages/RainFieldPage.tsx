import React, { useCallback, useEffect, useState } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { openRainField } from '../exhibitions/rain/visit';
import { applyPageMeta } from '../utils/pageMeta';

const LINES: Record<string, string> = {
  가랑비: '가랑비 · 빗줄기 사이를 걸어 보세요',
  비: '비 · 바닥을 누르면 둘레의 비가 밝아져요',
  소나기: '소나기 · 가운데로 빗물이 모여 땅속으로 스며요',
};

/**
 * 비 (/exhibitions/rain, 공개) — 걸어서 보는 방. 제주 이야기 "숨골"의 첫 장면으로, 들에 비가 내리고 빗물이 땅속으로 스민다.
 * 그림·음원 파일 없이 모두 이 전시를 위해 만들었다. 그리기·걷기·소리는 exhibitions/rain, 화면 틀은 WalkRoom이 맡는다.
 */
export default function RainFieldPage() {
  const [rain, setRain] = useState('');

  useEffect(() => applyPageMeta({
    title: '비 | Happiness 전시',
    description: '어두운 들에 빗줄기가 빛의 실처럼 내리는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  const open = useCallback((host: HTMLElement, onTour: (on: boolean) => void) => openRainField(host, onTour, setRain), []);

  return (
    <WalkRoom
      kind="rain"
      title="비"
      lead="돌담을 두른 들에 비가 내려요. 빗줄기는 빛의 실이 되어 떨어지고, 닿은 자리마다 물결이 번져요. 빗속을 걷다가 화면을 꾹 눌러 비를 멈춰 보세요. 소리를 켜고 들어오세요."
      note="제주 이야기 ‘숨골’의 첫 장면. 그림과 소리는 모두 이 전시를 위해 새로 만들었어요."
      ground="4,7,10"
      tip="꾹 누르면 비가 멈춰요."
      open={open}
      caption={LINES[rain] ?? ''}
      about={{
        label: '전시 이야기',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>숨골 · 첫 장면 ‘비’</p>
            <p style={{ margin: '0 0 10px' }}>
              제주에 내린 비는 강으로 흐르지 않고, 돌 틈의 숨골로 스며 땅속을 지나 바닷가에서 다시 솟아요.
              이 방은 그 처음, 들에 비가 내리는 장면이에요. 가운데 밝은 자리가 빗물이 스미는 숨골이에요.
            </p>
            <p style={{ margin: '0 0 10px' }}>
              화면을 꾹 누르고 있으면 비가 공중에 멈춰요. 누른 채로 끌면 멈춘 비 사이를 둘러볼 수 있고, 놓으면 한꺼번에 쏟아져요.
              키보드는 스페이스, VR은 컨트롤러 옆 단추예요.
            </p>
            <p style={{ margin: '0 0 4px', opacity: 0.8 }}>
              비는 가랑비에서 소나기로 굵어졌다가 다시 잦아들어요. 다음 장면은 ‘솟는 물’이에요.
            </p>
          </>
        ),
      }}
    />
  );
}
