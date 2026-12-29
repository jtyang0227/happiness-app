import React, { useCallback, useEffect } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import ExhibitionWall from '../components/explore/ExhibitionWall';
import { WALL_PIECES } from '../utils/wallPieces';
import { applyPageMeta } from '../utils/pageMeta';

/** 사진 벽 작품 하나를 화면 가득 (/exhibitions/wall/:piece, 공개) — DESIGN_PROMPT_wall-works.md */
export default function WallPiecePage() {
  const { piece } = useParams();
  const navigate = useNavigate();
  const leave = useCallback(() => navigate('/explore?tab=exhibitions'), [navigate]);
  const work = WALL_PIECES.find(p => p.key === piece);

  useEffect(() => work && applyPageMeta({
    title: `${work.title} | Happiness 전시`,
    description: `${work.text} 로그인 없이 만져 보는 사진 벽.`,
  }), [work]);

  if (!work) return <Navigate to={`/exhibitions/wall/${WALL_PIECES[0].key}`} replace />;
  return (
    <>
      <h1 className="sr-only">{work.title}, 만지는 사진 벽</h1>
      <ExhibitionWall full piece={work.key} leave="나가기" onLeave={leave} />
    </>
  );
}
