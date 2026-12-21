import React, { useEffect, useRef, useState } from 'react';
import type { GalleryAvatar, GalleryLayout, GalleryPoint } from '@happiness/api-contract';
import { AV_H, AV_W, TILE, drawAvatar, drawRoom, frameInner, pixelatePhoto } from './pixelArt';

/**
 * 꾸미기 격자 — 방을 같은 도트 그림으로 그리고, 누르거나 끌면 칸 좌표를 알려 준다(Phaser 없이 캔버스 하나).
 * 키보드: 방향키로 칸을 옮기고 Enter·Space로 지금 도구를 쓴다. 칸 설명은 부모가 aria-live로 읽어 준다.
 */
export default function RoomEditorCanvas({ layout, photoUrls, avatar, cursor, onCursor, onCellDown, onCellDrag, onCellUp, warnFrames, label }: {
  layout: GalleryLayout;
  photoUrls: Record<number, string>;
  avatar: GalleryAvatar;
  cursor: GalleryPoint | null;
  onCursor: (p: GalleryPoint) => void;
  onCellDown: (p: GalleryPoint) => void;
  onCellDrag: (p: GalleryPoint) => void;
  onCellUp: () => void;
  /** 빨간 테두리로 알릴 액자 번호(시작 자리에서 닿지 않는 액자) */
  warnFrames: number[];
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const thumbs = useRef(new Map<string, HTMLCanvasElement | 'loading' | 'failed'>());
  const [, setLoaded] = useState(0);
  const dragging = useRef(false);
  const last = useRef('');
  const W = layout.grid.w;
  const H = layout.grid.h;

  // 액자 사진 도트(주소별로 한 번만 불러온다)
  useEffect(() => {
    const cache = thumbs.current;
    layout.frames.forEach(f => {
      const url = photoUrls[f.photoId];
      if (!url || cache.has(url)) return;
      cache.set(url, 'loading');
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { cache.set(url, pixelatePhoto(img)); setLoaded(n => n + 1); };
      img.onerror = () => { cache.set(url, 'failed'); };
      img.src = url;
    });
  }, [layout.frames, photoUrls]);

  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.imageSmoothingEnabled = false;
    drawRoom(ctx, layout, TILE);
    layout.frames.forEach((f, i) => {
      const inner = frameInner(f.face);
      const th = thumbs.current.get(photoUrls[f.photoId]);
      if (th && th !== 'loading' && th !== 'failed') ctx.drawImage(th, f.x * TILE + inner.x, f.y * TILE + inner.y, inner.size, inner.size);
      if (warnFrames.includes(i)) {
        ctx.strokeStyle = '#FF5A66';
        ctx.lineWidth = 2;
        ctx.strokeRect(f.x * TILE + 1, f.y * TILE + 1, TILE - 2, TILE - 2);
      }
    });
    // 시작 자리에 캐릭터
    const av = document.createElement('canvas');
    av.width = AV_W * 2;
    av.height = AV_H * 2;
    const actx = av.getContext('2d');
    if (actx) {
      drawAvatar(actx, avatar, 'down', 0);
      ctx.drawImage(av, layout.spawn.x * TILE + (TILE - av.width) / 2, layout.spawn.y * TILE + TILE - av.height - 2);
    }
    // 격자선(옅게)
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    for (let x = 1; x < W; x += 1) { ctx.beginPath(); ctx.moveTo(x * TILE + 0.5, 0); ctx.lineTo(x * TILE + 0.5, H * TILE); ctx.stroke(); }
    for (let y = 1; y < H; y += 1) { ctx.beginPath(); ctx.moveTo(0, y * TILE + 0.5); ctx.lineTo(W * TILE, y * TILE + 0.5); ctx.stroke(); }
    if (cursor) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.strokeRect(cursor.x * TILE + 1, cursor.y * TILE + 1, TILE - 2, TILE - 2);
    }
  });

  const cellOf = (e: React.PointerEvent): GalleryPoint | null => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || !rect.width) return null;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * W);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * H);
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    return { x, y };
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const cur = cursor ?? layout.spawn;
    const move: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const d = move[e.key];
    if (d) {
      e.preventDefault();
      onCursor({ x: Math.max(0, Math.min(W - 1, cur.x + d[0])), y: Math.max(0, Math.min(H - 1, cur.y + d[1])) });
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onCellDown(cur);
      onCellUp();
    }
  };

  return (
    <canvas ref={ref} width={W * TILE} height={H * TILE} tabIndex={0} role="application" aria-label={label}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        const p = cellOf(e);
        if (!p) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        dragging.current = true;
        last.current = `${p.x},${p.y}`;
        onCursor(p);
        onCellDown(p);
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        const p = cellOf(e);
        if (!p) return;
        const k = `${p.x},${p.y}`;
        if (k === last.current) return;
        last.current = k;
        onCursor(p);
        onCellDrag(p);
      }}
      onPointerUp={() => { if (dragging.current) { dragging.current = false; onCellUp(); } }}
      onPointerCancel={() => { if (dragging.current) { dragging.current = false; onCellUp(); } }}
      style={{ display: 'block', width: '100%', height: 'auto', imageRendering: 'pixelated', touchAction: 'none', borderRadius: 10, cursor: 'crosshair', outlineOffset: 3 }} />
  );
}
