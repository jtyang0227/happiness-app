import React, { useCallback, useEffect, useState } from 'react';
import WalkRoom from '../components/exhibition/WalkRoom';
import { WORKS } from '../exhibitions/monet/cycle';
import { openMonetRoom } from '../exhibitions/monet/visit';
import { applyPageMeta } from '../utils/pageMeta';

const SOURCE = '시카고 미술관(Art Institute of Chicago) 공개 이미지, CC0';

/**
 * 모네의 하루 (/exhibitions/monet-day, 공개) — 걸어서 보는 두 번째 방.
 * 모네의 그림 여섯 점이 벽을 두르고, 빛이 새벽부터 해질녘까지 차례로 지나간다.
 * 그리기·걷기·소리는 exhibitions/monet, 화면 틀은 WalkRoom이 맡는다.
 */
export default function MonetDayPage() {
  const [work, setWork] = useState(-1);

  useEffect(() => applyPageMeta({
    title: '모네의 하루 | Happiness 전시',
    description: '모네의 그림 여섯 점 사이로 하루의 빛이 지나가는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  const open = useCallback((host: HTMLElement, onTour: (on: boolean) => void) => openMonetRoom(host, onTour, setWork), []);
  const lit = work >= 0 ? WORKS[work] : null;

  return (
    <WalkRoom
      kind="monet-day"
      title="모네의 하루"
      lead="모네의 그림 여섯 점이 벽을 두른 방. 새벽부터 해질녘까지 빛이 그림을 차례로 지나가고, 바닥의 연못이 그림을 비춰요. 소리를 켜고 들어오세요."
      note={`그림: 클로드 모네. ${SOURCE}.`}
      ground="4,8,16"
      open={open}
      caption={lit ? `${lit.when} · ${lit.ko}, ${lit.year}` : '밤 · 밝은 붓 자국만 남아요'}
      about={{
        label: '작품 정보',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>벽에 걸린 그림 (하루의 순서)</p>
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
              그림은 모두 {SOURCE}. 방의 빛, 물, 소리는 이 전시를 위해 새로 만들었어요.
            </p>
          </>
        ),
      }}
    />
  );
}
