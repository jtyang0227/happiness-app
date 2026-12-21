/**
 * 픽셀 방(Phaser 4) — 이 컴포넌트가 처음 그려질 때만 Phaser를 내려받는다(첫 번들에 넣지 않는다).
 * React는 바깥 UI(도장·카드·미니맵·키보드), Phaser는 캔버스 안(방·캐릭터·해피·걷기)만 맡는다.
 */
import React, { useEffect, useRef } from 'react';
import type { GalleryAvatar, GalleryFace, GalleryLayout, GalleryPoint } from '@happiness/api-contract';
import { AV_H, AV_W, TILE, drawAvatar, drawHappy, drawRoom, frameInner, pixelatePhoto } from './pixelArt';
import { findPath, fitZoom, frameAt, frameOnWall, solidSet, standOf, walkable } from './galleryLogic';

export interface RoomController {
  walkTo: (p: GalleryPoint) => void;
  step: (dx: number, dy: number) => void;
  /** 걷던 자리 그대로 캐릭터 그림만 바꾼다 */
  setAvatar: (a: GalleryAvatar) => void;
}

const OPPOSITE: Record<GalleryFace, GalleryFace> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const DIRS: GalleryFace[] = ['down', 'up', 'left', 'right'];

function canvasOf(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx);
  return c;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = url;
  });
}

export default function PixelRoom({ layout, photoUrls, avatar, npc, reducedMotion, controllerRef, onStep, onArrive, onNpc, onReady, onError }: {
  layout: GalleryLayout;
  /** photoId → 썸네일 주소 */
  photoUrls: Record<number, string>;
  avatar: GalleryAvatar;
  /** 해피가 서 있을 칸(없으면 안 보임) */
  npc?: GalleryPoint | null;
  reducedMotion: boolean;
  controllerRef: React.MutableRefObject<RoomController | null>;
  onStep?: (p: GalleryPoint) => void;
  onArrive?: (p: GalleryPoint) => void;
  /** 해피를 누르거나 해피 쪽으로 걸으면 */
  onNpc?: () => void;
  onReady?: () => void;
  onError?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cb = useRef({ onStep, onArrive, onNpc, onReady, onError });
  cb.current = { onStep, onArrive, onNpc, onReady, onError };
  const avatarRef = useRef(avatar);
  avatarRef.current = avatar;

  // 캐릭터만 바뀌면 방을 새로 만들지 않는다(걷던 자리 유지) — 방이 아직 없으면 만들 때 avatarRef를 읽는다
  useEffect(() => {
    controllerRef.current?.setAvatar(avatar);
  }, [avatar, controllerRef]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let game: { destroy: (removeCanvas: boolean) => void } | null = null;
    let cancelled = false;

    (async () => {
      let Phaser: typeof import('phaser');
      try {
        Phaser = (await import('phaser')).default;
      } catch {
        cb.current.onError?.();
        return;
      }
      if (cancelled) return;
      const t = TILE;
      const W = layout.grid.w;
      const H = layout.grid.h;
      // 막힌 칸 = 기본 벽 + 가벽. 걸을 때는 해피 칸도 막는다(겹쳐 서지 않게) — 액자 판정은 walls 그대로
      const walls = solidSet(layout);
      const blocked = new Set(walls);
      const npcKey = npc ? `${npc.x},${npc.y}` : '';
      if (npc && walkable(layout, walls, npc.x, npc.y)) blocked.add(npcKey);
      const cx = (x: number) => x * t + t / 2;
      const by = (y: number) => y * t + t - 2;

      class Room extends Phaser.Scene {
        constructor() { super('room'); }

        create() {
          this.textures.addCanvas('room', canvasOf(W * t, H * t, ctx => drawRoom(ctx, layout, t)));
          this.add.image(0, 0, 'room').setOrigin(0, 0).setDepth(-10000);
          // 캐릭터 그림은 판 번호를 붙여 둔다 — 바꿀 때 새 판을 먼저 올리고 옛 판을 지운다
          let avVer = 0;
          const av = (dir: GalleryFace, step: 0 | 1) => `av${avVer}-${dir}-${step}`;
          const paintAvatar = (a: GalleryAvatar) => {
            for (const dir of DIRS) {
              for (const step of [0, 1] as const) {
                this.textures.addCanvas(av(dir, step), canvasOf(AV_W * 2, AV_H * 2, ctx => drawAvatar(ctx, a, dir, step)));
              }
            }
          };
          paintAvatar(avatarRef.current);
          this.textures.addCanvas('happy-0', canvasOf(24, 28, ctx => drawHappy(ctx)));
          this.textures.addCanvas('happy-1', canvasOf(24, 28, ctx => drawHappy(ctx, 0, 0, 2, true)));

          // 액자 사진 — 작은 도트로 줄여 얹는다. 못 불러오면 빈 액자 그대로
          layout.frames.forEach((f, i) => {
            const url = photoUrls[f.photoId];
            if (!url) return;
            loadImage(url).then((img) => {
              if (cancelled || !this.sys?.isActive()) return;
              const keyName = `ph-${i}`;
              this.textures.addCanvas(keyName, pixelatePhoto(img));
              const inner = frameInner(f.face);
              this.add.image(f.x * t + inner.x, f.y * t + inner.y, keyName).setOrigin(0, 0).setDisplaySize(inner.size, inner.size).setDepth(-9000);
            }).catch(() => { /* 사진이 막히면 빈 액자 */ });
          });

          let happy: Phaser.GameObjects.Image | null = null;
          if (npc && walkable(layout, walls, npc.x, npc.y)) {
            happy = this.add.image(cx(npc.x), by(npc.y), 'happy-0').setOrigin(0.5, 1).setDepth(by(npc.y));
            if (!reducedMotion) {
              this.tweens.add({ targets: happy, y: by(npc.y) - 2, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
              this.time.addEvent({
                delay: 3200,
                loop: true,
                callback: () => {
                  happy?.setTexture('happy-1');
                  this.time.delayedCall(160, () => happy?.setTexture('happy-0'));
                },
              });
            }
          }

          let cur: GalleryPoint = { ...layout.spawn };
          let facing: GalleryFace = 'up';
          let path: GalleryPoint[] = [];
          let moving: GalleryPoint | null = null;
          let foot: 0 | 1 = 0;
          const player = this.add.image(cx(cur.x), by(cur.y), av(facing, 0)).setOrigin(0.5, 1).setDepth(by(cur.y));

          const settle = () => {
            const fi = frameAt(layout, cur);
            if (fi >= 0) facing = OPPOSITE[layout.frames[fi].face];
            player.setTexture(av(facing, 0));
            cb.current.onArrive?.(cur);
          };

          const advance = () => {
            const next = path.shift();
            if (!next) {
              moving = null;
              settle();
              return;
            }
            const dx = next.x - cur.x;
            const dy = next.y - cur.y;
            facing = dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down';
            foot = foot === 0 ? 1 : 0;
            player.setTexture(av(facing, foot));
            moving = next;
            this.tweens.add({
              targets: player,
              x: cx(next.x),
              y: by(next.y),
              duration: 130,
              onUpdate: () => player.setDepth(player.y),
              onComplete: () => {
                cur = next;
                cb.current.onStep?.(cur);
                advance();
              },
            });
          };

          const walkTo = (target: GalleryPoint) => {
            const from = moving ?? cur;
            const p = findPath(layout, from, target, blocked);
            if (!p) return;
            if (reducedMotion) {
              const end = p.length ? p[p.length - 1] : from;
              this.tweens.killTweensOf(player);
              moving = null;
              path = [];
              cur = end;
              player.setPosition(cx(end.x), by(end.y)).setDepth(by(end.y));
              cb.current.onStep?.(cur);
              settle();
              return;
            }
            path = p;
            if (!moving) advance();
          };

          const step = (dx: number, dy: number) => {
            if (moving) return;
            const target = { x: cur.x + dx, y: cur.y + dy };
            if (walkable(layout, blocked, target.x, target.y)) {
              walkTo(target);
            } else {
              facing = dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down';
              player.setTexture(av(facing, 0));
              if (`${target.x},${target.y}` === npcKey) cb.current.onNpc?.();
            }
          };

          const setAvatar = (a: GalleryAvatar) => {
            const old = avVer;
            avVer += 1;
            paintAvatar(a);
            player.setTexture(av(facing, 0));
            for (const dir of DIRS) for (const st of [0, 1]) this.textures.remove(`av${old}-${dir}-${st}`);
          };

          controllerRef.current = { walkTo, step, setAvatar };

          this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
            if (Math.hypot(p.upX - p.downX, p.upY - p.downY) > 14) return;
            const tx = Math.floor(p.worldX / t);
            const ty = Math.floor(p.worldY / t);
            if (npcKey && `${tx},${ty}` === npcKey) {
              cb.current.onNpc?.();
              return;
            }
            if (walls.has(`${tx},${ty}`)) {
              const fi = frameOnWall(layout, tx, ty);
              if (fi >= 0) walkTo(standOf(layout.frames[fi]));
              return;
            }
            walkTo({ x: tx, y: ty });
          });

          const cam = this.cameras.main;
          const applyCamera = () => {
            const vw = this.scale.width;
            const vh = this.scale.height;
            const z = fitZoom(vw, vh, W, H, t);
            cam.setZoom(z);
            if (W * t * z <= vw && H * t * z <= vh) {
              cam.stopFollow();
              cam.removeBounds();
              cam.centerOn((W * t) / 2, (H * t) / 2);
            } else {
              // 한쪽만 넘칠 때(휴대폰 세로) 남는 쪽은 가운데 — 경계를 화면만큼 넓혀 방이 위에 붙지 않게
              const viewW = vw / z;
              const viewH = vh / z;
              const offX = W * t < viewW ? (W * t - viewW) / 2 : 0;
              const offY = H * t < viewH ? (H * t - viewH) / 2 : 0;
              cam.setBounds(offX, offY, Math.max(W * t, viewW), Math.max(H * t, viewH));
              cam.startFollow(player, true, 0.25, 0.25);
            }
          };
          applyCamera();
          this.scale.on('resize', applyCamera);
          cb.current.onReady?.();
        }
      }

      try {
        game = new Phaser.Game({
          type: Phaser.AUTO,
          parent: host,
          backgroundColor: '#0A0A0A',
          pixelArt: true,
          banner: false,
          audio: { noAudio: true },
          scale: { mode: Phaser.Scale.RESIZE, width: host.clientWidth || 390, height: host.clientHeight || 600 },
          scene: Room,
        });
      } catch {
        cb.current.onError?.();
      }
    })();

    return () => {
      cancelled = true;
      controllerRef.current = null;
      game?.destroy(true);
    };
    // 방·사진이 바뀌면 새로 그린다(부모가 메모해서 넘긴다). 캐릭터는 위 effect가 그림만 바꾼다
  }, [layout, photoUrls, npc, reducedMotion, controllerRef]);

  return <div ref={hostRef} style={{ position: 'absolute', inset: 0, touchAction: 'none', overflow: 'hidden' }} aria-hidden="true" />;
}
