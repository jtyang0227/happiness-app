import React, { useCallback, useEffect, useState } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { openIncursion } from '../exhibitions/incursion/visit';
import type { Stage } from '../exhibitions/incursion/walk';
import { applyPageMeta } from '../utils/pageMeta';

const LINES: Record<Stage, string> = {
  멀리: '멀리 · 저녁 하늘에서 또 하나의 지구가 아주 천천히 떨어져요',
  낙하: '낙하 · 산과 한강이 보이고, 거꾸로 선 서울이 다가와요',
  포화: '포화 · 두 도시 사이로 로켓이 호를 그리며 오가요',
  발사: '발사 · 가까운 거리에서 로켓이 한꺼번에 솟아요',
  충돌: '충돌 · 두 남산의 탑 끝이 맞닿아요',
  빛: '빛 · 두 서울이 금빛 구름에 덮여요',
};

/**
 * 인커전 (/exhibitions/incursion, 공개) — 걸어서 보는 방. 기와지붕 위에서, 저녁 하늘 멀리 뜬 또 하나의 지구가 천천히 떨어져 거꾸로 선 서울이 되고 발아래의 서울과 부딪히는 것을 본다.
 * 그리기·걷기·소리는 exhibitions/incursion, 화면 틀은 WalkRoom이 맡는다. 기획 PLANNING_incursion-room.md. 옛 주소 /exhibitions/falling-earth는 여기로 온다.
 */
export default function IncursionPage() {
  const [stage, setStage] = useState<Stage>('멀리');

  useEffect(() => applyPageMeta({
    title: '인커전 | Happiness 전시',
    description: '해 질 녘 기와지붕 위, 저녁 하늘 멀리서 또 하나의 지구가 천천히 떨어져 부딪히는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  const open = useCallback((host: HTMLElement, onTour: (on: boolean) => void) => openIncursion(host, onTour, setStage), []);

  return (
    <WalkRoom
      kind="incursion"
      title="인커전"
      lead="해 질 녘의 기와지붕 위. 저녁 하늘 멀리 또 하나의 지구가 떠서 아주 천천히 떨어져요. 가까워지면 산과 한강이 보이고, 거꾸로 선 서울이 되어 머리 위까지 내려와요. 소리를 켜고 들어오세요."
      note="폭발하는 장면과 밝은 빛이 나와요."
      tip="고개를 들면 기와와 재가 하늘로 끌려 올라가요."
      ground="9,12,14"
      open={open}
      caption={LINES[stage]}
      about={{
        label: '전시 이야기',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>인커전</p>
            <p style={{ margin: '0 0 10px' }}>
              인커전은 남의 자리로 밀고 들어간다는 뜻의 영어 단어예요. 똑같은 두 지구가 서로의 하늘로 밀고 들어오는 2분을 담았어요.
              저녁 하늘 멀리 떠 있던 지구가 겨우 알아챌 만큼 천천히 떨어지면서 한반도의 불빛, 산줄기와 한강, 거꾸로 선 서울이 차례로 드러나요. 남산의 탑 끝이 서로 닿으면 빛의 고리가 번지고, 빛이 걷히면 다시 처음의 저녁이에요.
            </p>
            <p style={{ margin: '0 0 10px' }}>
              지붕 위의 재를 눈여겨보세요. 내려앉던 재가 두 땅이 가까워지면 멈췄다가, 거꾸로 떠올라요. 뒤를 돌아보면 한옥 마을이 산으로 이어져요.
            </p>
            <p style={{ margin: '0 0 10px' }}>
              하늘의 지구와 발아래의 서울은 널리 알려진 생김새를 따라 새로 그리고 지었어요. 해안선과 건물, 거리는 실제와 다르고, 한반도는 잘 보이도록 크게 그렸어요.
            </p>
            <p style={{ margin: '0 0 4px', opacity: 0.8 }}>
              도시와 연기, 소리는 모두 이 전시를 위해 새로 만들었어요. 특정 영화나 만화와 관계없는 창작 전시이고, 전시에 나오는 건물과 시설의 운영사와도 관계가 없어요.
            </p>
          </>
        ),
      }}
    />
  );
}
