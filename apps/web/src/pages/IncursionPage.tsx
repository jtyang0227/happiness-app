import React, { useCallback, useEffect, useState } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { openIncursion } from '../exhibitions/incursion/visit';
import type { Stage } from '../exhibitions/incursion/walk';
import { applyPageMeta } from '../utils/pageMeta';

const LINES: Record<Stage, string> = {
  멀리: '멀리 · 저녁 하늘에 또 하나의 지구가 떠서, 아주 천천히 떨어지고 있어요',
  낙하: '낙하 · 산과 강이 보이고, 거꾸로 선 서울이 다가와요',
  포화: '포화 · 두 도시 사이로 로켓이 호를 그리며 오가요',
  발사: '발사 · 가까운 거리에서 로켓이 한꺼번에 솟아요',
  충돌: '충돌 · 두 남산의 탑 끝이 맞닿아요',
  빛: '빛 · 두 서울이 금빛 구름에 덮여요',
};

/**
 * 인커전 (/exhibitions/incursion, 공개) — 걸어서 보는 방. 기와지붕 위에서, 발아래의 서울과 거꾸로 매달려 내려오는 또 하나의 서울이 부딪히는 것을 본다.
 * 그리기·걷기·소리는 exhibitions/incursion, 화면 틀은 WalkRoom이 맡는다. 기획 PLANNING_incursion-room.md. 옛 주소 /exhibitions/falling-earth는 여기로 온다.
 */
export default function IncursionPage() {
  const [stage, setStage] = useState<Stage>('멀리');

  useEffect(() => applyPageMeta({
    title: '인커전 | Happiness 전시',
    description: '해 질 녘 기와지붕 위, 머리 위로 또 하나의 서울이 거꾸로 내려와 부딪히는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  const open = useCallback((host: HTMLElement, onTour: (on: boolean) => void) => openIncursion(host, onTour, setStage), []);

  return (
    <WalkRoom
      kind="incursion"
      title="인커전"
      lead="해 질 녘의 기와지붕 위. 발아래에 서울이 있고, 머리 위에도 똑같은 서울이 거꾸로 매달려 내려와요. 두 남산의 탑 끝이 맞닿을 때까지 지붕 위를 걸으며 보세요. 소리를 켜고 들어오세요."
      note="폭발하는 장면과 밝은 빛이 나와요."
      tip="고개를 들면 기와와 불씨가 머리 위 도시로 끌려 올라가요."
      ground="9,12,14"
      open={open}
      caption={LINES[stage]}
      about={{
        label: '전시 이야기',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>인커전</p>
            <p style={{ margin: '0 0 10px' }}>
              인커전은 남의 자리로 밀고 들어간다는 뜻의 영어 단어예요. 똑같은 두 서울이 서로의 하늘로 밀고 들어오는 96초를 담았어요.
              처음엔 안개를 사이에 두고 마주 보다가, 가까워질수록 로켓이 오가고 거리에서 불꽃이 솟아요. 남산의 탑 끝이 서로 닿으면 위아래에서 구름이 솟아 만나고, 빛의 고리가 번져요. 빛이 걷히면 다시 처음의 저녁이에요.
            </p>
            <p style={{ margin: '0 0 10px' }}>
              기와지붕 너머로 보이는 것은 남산과 한강, 그 건너의 롯데월드타워예요. 뒤를 돌아보면 한옥 마을이 산으로 이어져요. 널리 알려진 자리를 따라 줄여서 새로 지은 도시라 건물 크기와 거리는 실제와 달라요.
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
