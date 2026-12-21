import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GalleryAvatar, GalleryLayout, GalleryPoint } from '@happiness/api-contract';
import { AV_H, AV_W, TILE, defaultArt, drawAvatar, drawRoom, frameInner, pixelatePhoto } from './pixelArt';
import { ART_COUNT, artOf, isPhotoFrame } from './galleryLogic';

/** 이만큼 움직이면 누르기가 아니라 끌기 */
const DRAG_PX = 6;

/**
 * 꾸미기 격자 — 방을 같은 도트 그림으로 그리고(Phaser 없이 캔버스 하나), 누르기·끌기를 칸 좌표로 알려 준다.
 * - 누르기만 하면 onTap(지금 도구 동작).
 * - canDrag가 참인 칸(가벽)에서 끌면 onDragStart → onDragMove(칸이 바뀔 때마다) → onDragEnd.
 * - 그 밖의 끌기는 화면 이동 — 부모(스크롤 상자)를 상하좌우로, 상자가 끝에 닿으면 손가락은 페이지를 위아래로 움직인다.
 * - 마우스를 올린 칸은 옅게 표시하고, ghost가 알려 준 칸(놓일 가벽·걸릴 자리·빠질 것)을 미리 보여 준다.
 * 키보드: onKey가 먼저 받고(가벽 밀기·돌리기), 아니면 방향키로 칸을 옮기고 Enter·Space로 누른다.
 */
export type CellGhost = { tiles: GalleryPoint[]; tone: 'add' | 'remove' | 'pick' };

export default function RoomEditorCanvas({
  layout, photoUrls, avatar, cursor, selected, cell, onCursor, onTap, canDrag, onDragStart, onDragMove, onDragEnd, onKey, ghost, warnFrames, label,
}: {
  layout: GalleryLayout;
  photoUrls: Record<number, string>;
  avatar: GalleryAvatar;
  cursor: GalleryPoint | null;
  /** 고른 가벽 번호(노란 테두리) */
  selected: number | null;
  /** 한 칸의 화면 크기(px). 없으면 너비에 맞춤 */
  cell?: number;
  /** 마우스를 올린 칸에서 지금 도구가 할 일(없으면 null) */
  ghost?: (p: GalleryPoint) => CellGhost | null;
  onCursor: (p: GalleryPoint) => void;
  onTap: (p: GalleryPoint) => void;
  canDrag: (p: GalleryPoint) => boolean;
  onDragStart: (p: GalleryPoint) => void;
  onDragMove: (p: GalleryPoint) => void;
  onDragEnd: () => void;
  /** 처리했으면 true — 기본 동작(칸 옮기기)을 건너뛴다 */
  onKey?: (e: React.KeyboardEvent) => boolean;
  /** 빨간 테두리로 알릴 액자 번호(시작 자리에서 닿지 않는 액자) */
  warnFrames: number[];
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const thumbs = useRef(new Map<string, HTMLCanvasElement | 'loading' | 'failed'>());
  const arts = useMemo(() => Array.from({ length: ART_COUNT }, (_, i) => defaultArt(i)), []);
  const [, setLoaded] = useState(0);
  const [hover, setHover] = useState<GalleryPoint | null>(null);
  const gesture = useRef<{
    id: number; type: string; sx: number; sy: number; lastX: number; lastY: number; cell: GalleryPoint; grab: boolean; mode: 'none' | 'drag' | 'pan'; last: string;
  } | null>(null);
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
    drawRoom(ctx, layout, TILE, { selected });
    layout.frames.forEach((f, i) => {
      const inner = frameInner(f.face);
      const fx = f.x * TILE + inner.x;
      const fy = f.y * TILE + inner.y;
      if (!isPhotoFrame(f)) {
        // 기본 그림 — 사진을 걸 자리라는 뜻으로 오른쪽 아래에 ＋ 표시
        ctx.drawImage(arts[artOf(f)], fx, fy, inner.size, inner.size);
        ctx.fillStyle = 'rgba(17,17,17,0.82)';
        ctx.fillRect(fx + inner.size - 9, fy + inner.size - 9, 9, 9);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(fx + inner.size - 7, fy + inner.size - 5, 5, 1);
        ctx.fillRect(fx + inner.size - 5, fy + inner.size - 7, 1, 5);
      }
      const th = thumbs.current.get(photoUrls[f.photoId]);
      if (th && th !== 'loading' && th !== 'failed') ctx.drawImage(th, fx, fy, inner.size, inner.size);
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
    // 마우스를 올린 칸 — 지금 도구로 누르면 생길 일을 미리
    if (hover && hover.x < W && hover.y < H) {
      const g = ghost?.(hover) ?? null;
      if (g) {
        ctx.fillStyle = g.tone === 'remove' ? 'rgba(255,90,102,0.45)' : g.tone === 'add' ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.14)';
        ctx.strokeStyle = g.tone === 'remove' ? '#FF5A66' : '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.setLineDash(g.tone === 'pick' ? [] : [5, 4]);
        g.tiles.forEach(t => {
          ctx.fillRect(t.x * TILE, t.y * TILE, TILE, TILE);
          ctx.strokeRect(t.x * TILE + 1, t.y * TILE + 1, TILE - 2, TILE - 2);
        });
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(hover.x * TILE + 1, hover.y * TILE + 1, TILE - 2, TILE - 2);
      }
    }
    if (cursor) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.strokeRect(cursor.x * TILE + 1, cursor.y * TILE + 1, TILE - 2, TILE - 2);
    }
  });

  const cellOf = (e: { clientX: number; clientY: number }): GalleryPoint | null => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || !rect.width) return null;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * W);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * H);
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    return { x, y };
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (onKey?.(e)) return;
    const cur = cursor ?? layout.spawn;
    const move: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const d = move[e.key];
    if (d) {
      e.preventDefault();
      setHover(null);
      onCursor({ x: Math.max(0, Math.min(W - 1, cur.x + d[0])), y: Math.max(0, Math.min(H - 1, cur.y + d[1])) });
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onTap(cur);
    }
  };

  const end = (cancelled: boolean) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.mode === 'drag') onDragEnd();
    else if (g.mode === 'none' && !cancelled) { onCursor(g.cell); onTap(g.cell); }
    if (ref.current) ref.current.style.cursor = 'pointer';
  };

  return (
    <canvas ref={ref} width={W * TILE} height={H * TILE} tabIndex={0} role="application" aria-label={label}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const p = cellOf(e);
        if (!p) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        gesture.current = {
          id: e.pointerId, type: e.pointerType, sx: e.clientX, sy: e.clientY, lastX: e.clientX, lastY: e.clientY,
          cell: p, grab: canDrag(p), mode: 'none', last: `${p.x},${p.y}`,
        };
      }}
      onPointerMove={(e) => {
        const g = gesture.current;
        const el = e.currentTarget;
        if (!g) {
          if (e.pointerType === 'mouse') {
            const p = cellOf(e);
            el.style.cursor = p && canDrag(p) ? 'grab' : 'pointer';
            setHover(h => (p ? (h && h.x === p.x && h.y === p.y ? h : p) : null));
          }
          return;
        }
        if (g.id !== e.pointerId) return;
        const dx = e.clientX - g.sx;
        const dy = e.clientY - g.sy;
        if (g.mode === 'none') {
          if (Math.hypot(dx, dy) < DRAG_PX) return;
          g.mode = g.grab ? 'drag' : 'pan';
          setHover(null);
          if (g.mode === 'drag') { el.style.cursor = 'grabbing'; onDragStart(g.cell); }
          else el.style.cursor = 'move';
        }
        if (g.mode === 'pan') {
          const box = el.parentElement;
          const wantX = g.lastX - e.clientX;
          const wantY = g.lastY - e.clientY;
          g.lastX = e.clientX;
          g.lastY = e.clientY;
          let restY = wantY;
          if (box) {
            const before = box.scrollTop;
            box.scrollLeft += wantX;
            box.scrollTop += wantY;
            restY = wantY - (box.scrollTop - before);
          }
          // 상자가 더 못 움직이면 손가락은 페이지를 위아래로(캔버스가 기본 스크롤을 막고 있어서)
          if (g.type !== 'mouse' && Math.abs(restY) >= 1) window.scrollBy(0, restY);
          return;
        }
        const p = cellOf(e);
        if (!p) return;
        const k = `${p.x},${p.y}`;
        if (k === g.last) return;
        g.last = k;
        onDragMove(p);
      }}
      onPointerUp={() => end(false)}
      onPointerCancel={() => end(true)}
      onPointerLeave={() => setHover(null)}
      style={{
        display: 'block', margin: '0 auto', width: cell ? W * cell : '100%', maxWidth: cell ? 'none' : '100%', height: 'auto', imageRendering: 'pixelated',
        touchAction: 'none', borderRadius: 10, cursor: 'pointer', outlineOffset: 3,
      }} />
  );
}
