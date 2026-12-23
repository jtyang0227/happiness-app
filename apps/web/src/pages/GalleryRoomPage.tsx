import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import WalkRoom from '../components/exhibition/WalkRoom';
import { FUJI, PARIS, type Show } from '../exhibitions/gallery/shows';
import { openGallery, type Trial } from '../exhibitions/gallery/visit';
import { applyPageMeta } from '../utils/pageMeta';

const SOURCE = '시카고 미술관(Art Institute of Chicago) 공개 이미지, CC0';

interface Text {
  show: Show;
  kind: string;
  title: string;
  lead: string;
  note: string;
  description: string;
  ground: string;
}

const TEXTS: Record<'fuji' | 'paris', Text> = {
  fuji: {
    show: FUJI,
    kind: 'fuji-views',
    title: '후지산 서른여섯 경치',
    lead: '호쿠사이의 판화 아홉 점이 걸린 긴 전시실. 양쪽 벽의 여덟 점을 지나 끝까지 걸어가면 큰 파도가 기다려요. 소리를 켜고 들어오세요.',
    note: `그림: 가쓰시카 호쿠사이. ${SOURCE}.`,
    description: '호쿠사이의 후지산 판화 아홉 점이 걸린 긴 전시실. 로그인 없이 걸어서 보는 전시.',
    ground: '3,5,11',
  },
  paris: {
    show: PARIS,
    kind: 'paris-afternoon',
    title: '파리의 오후',
    lead: '쇠라, 카유보트, 르누아르, 반 고흐. 19세기 파리의 그림 아홉 점이 걸린 붉은 전시실을 걸어서 봐요. 소리를 켜고 들어오세요.',
    note: `그림: 쇠라, 카유보트, 르누아르, 반 고흐, 세잔, 툴루즈 로트레크, 드가, 카사트. ${SOURCE}.`,
    description: '쇠라와 반 고흐를 비롯한 19세기 파리의 그림 아홉 점이 걸린 전시실. 로그인 없이 걸어서 보는 전시.',
    ground: '10,5,5',
  },
};

/**
 * 긴 전시실 (/exhibitions/fuji-views, /exhibitions/paris-afternoon, 공개) — 그림이 걸린 복도를 걸어서 본다.
 * 그리기·걷기·소리는 exhibitions/gallery, 화면 틀은 WalkRoom, 무엇을 거는지는 exhibitions/gallery/shows가 맡는다.
 */
export default function GalleryRoomPage({ name }: { name: 'fuji' | 'paris' }) {
  const text = TEXTS[name];
  const { pieces } = text.show;
  const [work, setWork] = useState(-1);

  useEffect(() => applyPageMeta({ title: `${text.title} | Happiness 전시`, description: text.description }), [text]);

  // 새 그리기 시험 — 주소에 ?gfx=next(WebGPU, 못 쓰면 WebGL2) 또는 ?gfx=next-gl(WebGL2로 고정)을 붙였을 때만.
  // 새 렌더러는 그때만 내려받는다. 못 받으면 지금 방으로 연다.
  const [params] = useSearchParams();
  const gfx = params.get('gfx');
  const wanted = gfx === 'next' || gfx === 'next-gl';
  const [trial, setTrial] = useState<Trial | 'none' | null>(null);
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    import('../exhibitions/gallery/room-next')
      .then(({ HallNext }) => {
        if (live) setTrial({ stage: (canvas, small) => new HallNext(canvas, small, text.show, { forceWebGL: gfx === 'next-gl' }) });
      })
      .catch(() => { if (live) setTrial('none'); });
    return () => { live = false; };
  }, [wanted, gfx, text]);

  const open = useCallback(
    (host: HTMLElement, onTour: (on: boolean) => void) => openGallery(host, onTour, setWork, text.show, trial && trial !== 'none' ? trial : undefined),
    [text, trial],
  );
  const near = work >= 0 ? pieces[work] : null;

  if (wanted && !trial) return <div style={{ minHeight: 'var(--app-vh)', background: '#000' }} />;

  return (
    <WalkRoom
      kind={text.kind}
      title={text.title}
      lead={text.lead}
      note={text.note}
      ground={text.ground}
      open={open}
      caption={near ? `${near.artistKo} · ${near.ko}, ${near.year}` : ''}
      about={{
        label: '작품 정보',
        body: (
          <>
            <p style={{ margin: '0 0 10px', fontWeight: 700 }}>걸린 그림 (입구에서 안쪽으로)</p>
            <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {[...pieces.slice(1), pieces[0]].map(p => (
                <li key={p.id} style={{ margin: '0 0 8px' }}>
                  {p.artistKo}: {p.ko}, {p.year}
                  <br />
                  <span lang="en" style={{ opacity: 0.8 }}>{p.artist}. {p.title}. The Art Institute of Chicago.</span>
                </li>
              ))}
            </ol>
            <p style={{ margin: '10px 0 4px', opacity: 0.8 }}>
              그림은 모두 {SOURCE}. 전시실의 빛과 소리는 이 전시를 위해 새로 만들었어요.
            </p>
          </>
        ),
      }}
    />
  );
}
