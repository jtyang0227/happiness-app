import React, { useEffect, useRef } from 'react';
import type { GalleryAvatar, GalleryFace } from '@happiness/api-contract';
import { AV_H, AV_W, drawAvatar } from './pixelArt';

/** 캐릭터 도트 미리보기 — s배로 키워 그린다 */
export default function AvatarPreview({ avatar, dir = 'down', scale = 6, label }: { avatar: GalleryAvatar; dir?: GalleryFace; scale?: number; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    drawAvatar(ctx, avatar, dir, 0, 0, 0, scale);
  }, [avatar, dir, scale]);
  return (
    <canvas ref={ref} width={AV_W * scale} height={AV_H * scale}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      style={{ imageRendering: 'pixelated', display: 'block' }} />
  );
}
