import React, { useCallback, useEffect, useState } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { WORKS } from '../exhibitions/monet/cycle';
import { openMonetRoom } from '../exhibitions/monet/visit';
import { applyPageMeta } from '../utils/pageMeta';

const SOURCE = '시카고 미술관(Art Institute of Chicago) 공개 이미지, CC0';

/**
 * 모네의 하루 (/exhibitions/monet-day, 공개) — 걸어서 보는 두 번째 방.
 * 수련이 뜬 연못을 모네의 그림 여섯 점이 둘러서고, 그림을 따라 걸으면 새벽부터 밤까지 해가 움직인다.
 * 그리기·걷기·소리는 exhibitions/monet, 화면 틀은 WalkRoom이 맡는다.
 */
export default function MonetDayPage() {
  const [work, setWork] = useState(-1);

  useEffect(() => applyPageMeta({
    title: '모네의 하루 | Happiness 전시',
    description: '모네의 그림 여섯 점이 둘러선 연못 정원. 걷는 만큼 해가 움직이는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  const open = useCallback((host: HTMLElement, onTour: (on: boolean) => void) => openMonetRoom(host, onTour, setWork), []);
  const lit = work >= 0 ? WORKS[work] : null;

  return (
    <WalkRoom
      kind="monet-day"
      title="모네의 하루"
      lead="수련이 뜬 연못을 모네의 그림 여섯 점이 둘러섰어요. 그림을 따라 걸으면 걷는 만큼 해가 움직이고, 되돌아 걸으면 저녁이 다시 낮이 돼요. 소리를 켜고 들어오세요."
      note={`그림: 클로드 모네. ${SOURCE}.`}
      ground="4,8,16"
      tip="그림을 따라 돌면 해가 움직여요."
      open={open}
      caption={lit ? `${lit.when} · ${lit.ko}, ${lit.year}` : '밤 · 수련이 오므리고 달이 떠요'}
      about={{
        label: '작품 정보',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>연못에 둘러선 그림 (하루의 순서)</p>
            <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {WORKS.map(w => (
                <li key={w.id} style={{ margin: '0 0 8px' }}>
                  {w.when}: {w.ko}, {w.year}
                  <br />
                  <span lang="en" style={{ opacity: 0.8 }}>Claude Monet. {w.title}, {w.year}. The Art Institute of Chicago.</span>
                </li>
              ))}
            </ol>
            <p style={{ margin: '10px 0 4px', opacity: 0.8 }}>
              그림은 모두 {SOURCE}. 정원과 빛, 소리는 이 전시를 위해 새로 만들었어요.
            </p>
          </>
        ),
      }}
    />
  );
}
