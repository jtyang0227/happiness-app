import React, { useCallback, useEffect, useState } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { openEdoSeasons } from '../exhibitions/edo/visit';
import { SEASONS, WORKS, type SeasonName } from '../exhibitions/edo/walk';
import { applyPageMeta } from '../utils/pageMeta';

const SOURCE = '시카고 미술관(Art Institute of Chicago) 공개 이미지, CC0';

const LINES: Record<SeasonName, string> = {
  봄: '봄 · 매화와 벚꽃, 꽃잎이 내려요',
  여름: '여름 · 잉어 깃발과 소나기, 붓꽃',
  가을: '가을 · 칠석과 단풍, 불꽃놀이',
  겨울: '겨울 · 눈 내린 아사쿠사와 여우불',
};

/**
 * 에도의 사계 (/exhibitions/edo-seasons, 공개) — 걸어서 보는 방.
 * 네 벽에 히로시게 〈명소 에도 백경〉 열두 점이 계절마다 세 점씩 걸리고, 계절이 돌 때마다 방 안에 꽃잎·비·단풍·눈이 내린다.
 * 그림은 원작 그대로 두고 빛만 옮긴다. 그리기·걷기·소리는 exhibitions/edo, 화면 틀은 WalkRoom이 맡는다.
 */
export default function EdoSeasonsPage() {
  const [season, setSeason] = useState<SeasonName | ''>('');

  useEffect(() => applyPageMeta({
    title: '에도의 사계 | Happiness 전시',
    description: '히로시게의 판화 열두 점 사이로 봄·여름·가을·겨울이 지나가는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  const open = useCallback((host: HTMLElement, onTour: (on: boolean) => void) => openEdoSeasons(host, onTour, setSeason), []);

  return (
    <WalkRoom
      kind="edo-seasons"
      title="에도의 사계"
      lead="히로시게가 그린 에도의 명소 열두 점이 네 벽에 걸린 방. 봄, 여름, 가을, 겨울이 차례로 벽을 밝히고 방 안에는 꽃잎과 비, 단풍과 눈이 내려요. 소리를 켜고 들어오세요."
      note={`그림: 우타가와 히로시게, 〈명소 에도 백경〉. ${SOURCE}.`}
      ground="6,6,10"
      open={open}
      caption={season ? LINES[season] : ''}
      about={{
        label: '작품 정보',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>벽에 걸린 그림 (계절마다 왼쪽부터)</p>
            {SEASONS.map(s => (
              <ol key={s} style={{ margin: '0 0 6px', padding: 0, listStyle: 'none' }} aria-label={s}>
                {WORKS.filter(w => w.season === s).map(w => (
                  <li key={w.id} style={{ margin: '0 0 8px' }}>
                    {s}: {w.ko}, {w.year}
                    <br />
                    <span lang="en" style={{ opacity: 0.8 }}>Utagawa Hiroshige. {w.title}, {w.year}. The Art Institute of Chicago.</span>
                  </li>
                ))}
              </ol>
            ))}
            <p style={{ margin: '10px 0 4px', opacity: 0.8 }}>
              그림은 모두 {SOURCE}. 계절은 히로시게가 이 연작을 나눈 그대로예요(칠석과 불꽃놀이는 음력으로 가을).
              그림은 고치지 않았고, 방의 빛과 내리는 것, 소리는 이 전시를 위해 새로 만들었어요.
            </p>
          </>
        ),
      }}
    />
  );
}
