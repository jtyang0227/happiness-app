import React, { useEffect, useRef } from 'react';
import type { GalleryLayout, GalleryPoint } from '@happiness/api-contract';
import { isPhotoFrame, partTiles, partitionsOf, visibleWalls } from './galleryLogic';

/**
 * 전시장 지도 — 관람 화면 오른쪽 위 작은 지도와, 눌러서 여는 큰 지도가 같이 쓴다.
 * 흰 점 = 나, 베이지 = 아직 안 본 액자, 초록 = 도장 받은 액자, 어두운 회색 = 사진을 걸기 전 기본 그림. onPick을 주면 누른 칸을 알려 준다.
 */
export const MAP_COLORS = { me: '#FFFFFF', unseen: '#E8D9B0', seen: '#7BE3A4', blank: '#77736A' } as const;

interface Props {
  layout: GalleryLayout;
  pos: GalleryPoint | null;
  stamps: Set<number>;
  /** 한 칸의 픽셀 수 */
  scale: number;
  onPick?: (p: GalleryPoint) => void;
  style?: React.CSSProperties;
}

export default function GalleryMap({ layout, pos, stamps, scale: s, onPick, style }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = layout.grid;
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w * s, h * s);
    // 바닥은 옅게, 바닥과 맞닿은 벽만 — 전시장 바깥은 비워 둬서 방 모양이 보이게
    const wallKeys = new Set(layout.walls.map(p => `${p.x},${p.y}`));
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (!wallKeys.has(`${x},${y}`)) ctx.fillRect(x * s, y * s, s, s);
      }
    }
    ctx.fillStyle = '#5A5A5A';
    visibleWalls(layout).forEach(p => ctx.fillRect(p.x * s, p.y * s, s, s));
    ctx.fillStyle = '#B8B4AA';
    partitionsOf(layout).forEach(part => partTiles(part).forEach(p => ctx.fillRect(p.x * s, p.y * s, s, s)));
    // 기본 그림 먼저 — 같은 칸에 사진 액자가 있으면 그 색이 위로
    [...layout.frames].sort((a, b) => Number(isPhotoFrame(a)) - Number(isPhotoFrame(b))).forEach(f => {
      ctx.fillStyle = !isPhotoFrame(f) ? MAP_COLORS.blank : stamps.has(f.photoId) ? MAP_COLORS.seen : MAP_COLORS.unseen;
      ctx.fillRect(f.x * s, f.y * s, s, s);
    });
    const me = pos ?? layout.spawn;
    const pad = s >= 8 ? 0 : 1;
    ctx.fillStyle = MAP_COLORS.me;
    ctx.fillRect(me.x * s - pad, me.y * s - pad, s + pad * 2, s + pad * 2);
  }, [layout, pos, stamps, w, h, s]);

  return (
    <canvas ref={ref} width={w * s} height={h * s} aria-hidden="true"
      onClick={onPick ? (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const x = Math.floor(((e.clientX - r.left) / r.width) * w);
        const y = Math.floor(((e.clientY - r.top) / r.height) * h);
        if (x >= 0 && y >= 0 && x < w && y < h) onPick({ x, y });
      } : undefined}
      style={{ display: 'block', imageRendering: 'pixelated', cursor: onPick ? 'pointer' : undefined, ...style }} />
  );
}
