/**
 * 픽셀 방(Phaser 4) — 이 컴포넌트가 처음 그려질 때만 Phaser를 내려받는다(첫 번들에 넣지 않는다).
 * React는 바깥 UI(도장·카드·미니맵·키보드), Phaser는 캔버스 안(방·캐릭터·해피·걷기)만 맡는다.
 * 조작: 바닥 누르기 = 그 자리로, 누른 채 끌기 = 그 방향으로 계속(조종 표시), 두 손가락·휠 = 확대·축소.
 * 키보드는 useRoomKeys가 hold()로 넘긴다.
 */
import React, { useEffect, useRef, useState } from 'react';
import type { GalleryAvatar, GalleryFace, GalleryLayout, GalleryPoint } from '@happiness/api-contract';
import { AV_H, AV_W, TILE, defaultArt, drawAvatar, drawHappy, drawRoom, frameInner, pixelatePhoto } from './pixelArt';
import { artOf, clampZoom, dragDirs, findPath, fitZoom, frameAt, frameOnWall, isPhotoFrame, solidSet, standOf, stepZoom, walkable, type WalkDir } from './galleryLogic';

export interface RoomController {
  walkTo: (p: GalleryPoint) => void;
  /** 이 방향으로 계속 걷는다(막히면 alt). null이면 그만 — 걷던 한 칸은 마저 걷는다 */
  hold: (main: WalkDir | null, alt?: WalkDir | null) => void;
  /** 확대 한 단계(+1)·축소(-1) */
  zoomBy: (dir: 1 | -1) => void;
  /** 두 손가락으로 벌리는 동안의 배율(끝나면 zoomBy(0)처럼 가까운 단계로 맞춘다) */
  zoomTo: (z: number, snap?: boolean) => void;
  zoom: () => number;
  /** 걷던 자리 그대로 캐릭터 그림만 바꾼다 */
  setAvatar: (a: GalleryAvatar) => void;
  /** 도장 받은 사진(photoId) — 안 본 액자는 반짝이고, 새로 받으면 도장이 찍힌다 */
  setSeen: (seen: ReadonlySet<number>) => void;
  /** (3D만) 그 액자 앞으로 걸어가 액자를 바라본다 */
  walkToFrame?: (index: number) => void;
}

/** 끌어 걷기 조종 표시의 반지름(px) */
const JOY_R = 34;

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

/** 2px 도트로 찍는 작은 그림 — 줄마다 글자 하나가 한 점, 색은 표에서 */
function dots(rows: string[], colors: Record<string, string>, dot = 2) {
  return canvasOf(rows[0].length * dot, rows.length * dot, (ctx) => {
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      const c = colors[ch];
      if (!c) return;
      ctx.fillStyle = c;
      ctx.fillRect(x * dot, y * dot, dot, dot);
    }));
  });
}

const SPARK = ['..y..', '..w..', 'ywWwy', '..w..', '..y..'];
const SEAL = ['.kkkk.', 'kggggk', 'kgggwk', 'kwgwgk', 'kgwggk', '.kkkk.'];
const SHADOW = ['..kkkkkk..', 'kkkkkkkkkk', '..kkkkkk..'];
/** 도장을 받을 때 액자에서 떠오르는 "+1" */
const PLUS_ONE = ['....kkk..', '.kkkkwk..', 'kkwkwwk..', 'kwwwkwk..', 'kkwkkwkk.', '.kkkwwwk.', '...kkkkk.'];
const MARK_COLORS = { y: '#FFE9A8', w: '#FFF6D6', W: '#FFFFFF', k: '#0B2A1C', g: '#00C471' };

/** 액자 앞에 섰을 때 그 액자를 감싸는 모서리 표시 */
function ringCanvas(size: number) {
  return canvasOf(size, size, (ctx) => {
    const L = 8;
    const corners = (o: number, color: string) => {
      ctx.fillStyle = color;
      for (const [x, y, sx, sy] of [[0, 0, 1, 1], [size, 0, -1, 1], [0, size, 1, -1], [size, size, -1, -1]] as const) {
        ctx.fillRect(sx > 0 ? x + o : x - L - o, sy > 0 ? y + o : y - 2 - o, L, 2);
        ctx.fillRect(sx > 0 ? x + o : x - 2 - o, sy > 0 ? y + o : y - L - o, 2, L);
      }
    };
    corners(2, 'rgba(0,0,0,0.55)');
    corners(0, '#FFFFFF');
  });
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

export default function PixelRoom({ layout, photoUrls, avatar, npc, seen, start, reducedMotion, controllerRef, onStep, onArrive, onOpen, onNpc, onReady, onError }: {
  layout: GalleryLayout;
  /** photoId → 썸네일 주소 */
  photoUrls: Record<number, string>;
  avatar: GalleryAvatar;
  /** 해피가 서 있을 칸(없으면 안 보임) */
  npc?: GalleryPoint | null;
  /** 도장 받은 사진 — 넘기면 안 본 액자에 반짝임, 본 액자에 도장 표시(꾸미기 미리 보기는 안 넘긴다) */
  seen?: ReadonlySet<number>;
  /** 처음 설 칸(3D로 걷던 자리) — 없거나 막힌 칸이면 시작 자리 */
  start?: GalleryPoint | null;
  reducedMotion: boolean;
  controllerRef: React.MutableRefObject<RoomController | null>;
  onStep?: (p: GalleryPoint) => void;
  onArrive?: (p: GalleryPoint) => void;
  /** 액자를 눌렀고 그 앞에 섰다 — 사진을 크게 열 때 */
  onOpen?: (frameIndex: number) => void;
  /** 해피를 누르거나 해피 쪽으로 걸으면 */
  onNpc?: () => void;
  onReady?: () => void;
  onError?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cb = useRef({ onStep, onArrive, onOpen, onNpc, onReady, onError });
  cb.current = { onStep, onArrive, onOpen, onNpc, onReady, onError };
  const avatarRef = useRef(avatar);
  avatarRef.current = avatar;
  const seenRef = useRef(seen);
  seenRef.current = seen;
  const startRef = useRef(start);
  // 끌어 걷기·두 손가락 확대 — 캔버스에서 올라오는 포인터 이벤트로 본다(누르기는 Phaser가 받는다)
  const [joy, setJoy] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const touch = useRef<{
    pts: Map<number, { x: number; y: number }>;
    start: { id: number; x: number; y: number } | null;
    joy: boolean;
    pinch: { d: number; z: number } | null;
    /** 두 손가락을 쓴 뒤 손을 뗄 때 그 자리로 걸어가지 않게 */
    noTap: boolean;
    wheelAt: number;
  }>({ pts: new Map(), start: null, joy: false, pinch: null, noTap: false, wheelAt: 0 });

  // 캐릭터만 바뀌면 방을 새로 만들지 않는다(걷던 자리 유지) — 방이 아직 없으면 만들 때 avatarRef를 읽는다
  useEffect(() => {
    controllerRef.current?.setAvatar(avatar);
  }, [avatar, controllerRef]);

  useEffect(() => {
    if (seen) controllerRef.current?.setSeen(seen);
  }, [seen, controllerRef]);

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
          this.textures.addCanvas('room', canvasOf(W * t, H * t, ctx => drawRoom(ctx, layout, t, { lit: true })));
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
          this.textures.addCanvas('spark', dots(SPARK, MARK_COLORS));
          this.textures.addCanvas('seal', dots(SEAL, MARK_COLORS));
          this.textures.addCanvas('shadow', dots(SHADOW, { k: '#120C26' }));
          this.textures.addCanvas('plus', dots(PLUS_ONE, MARK_COLORS));
          this.textures.addCanvas('flash', canvasOf(4, 4, (ctx) => { ctx.fillStyle = '#FFF6D6'; ctx.fillRect(0, 0, 4, 4); }));
          this.textures.addCanvas('bit', dots(['w'], MARK_COLORS, 4));
          this.textures.addCanvas('mote', dots(['w'], MARK_COLORS));
          this.textures.addCanvas('ring', ringCanvas(t + 8));

          // 액자 사진 — 작은 도트로 줄여 얹는다. 못 불러오면 빈 액자 그대로
          layout.frames.forEach((f, i) => {
            if (!isPhotoFrame(f)) {
              // 기본 그림 — 사진을 걸기 전 자리
              const art = `art-${artOf(f)}`;
              if (!this.textures.exists(art)) this.textures.addCanvas(art, defaultArt(artOf(f)));
              const inner = frameInner(f.face);
              this.add.image(f.x * t + inner.x, f.y * t + inner.y, art).setOrigin(0, 0).setDisplaySize(inner.size, inner.size).setDepth(-9000);
              return;
            }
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
            this.add.image(cx(npc.x), by(npc.y) - 1, 'shadow').setAlpha(0.3).setDepth(by(npc.y) - 0.5);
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

          const from = startRef.current;
          let cur: GalleryPoint = from && walkable(layout, blocked, from.x, from.y) ? { ...from } : { ...layout.spawn };
          let facing: GalleryFace = 'up';
          let path: GalleryPoint[] = [];
          let moving: GalleryPoint | null = null;
          let foot: 0 | 1 = 0;
          let walked = false;
          const shadow = this.add.image(cx(cur.x), by(cur.y) - 1, 'shadow').setAlpha(0.32).setDepth(by(cur.y) - 0.5);
          const player = this.add.image(cx(cur.x), by(cur.y), av(facing, 0)).setOrigin(0.5, 1).setDepth(by(cur.y));
          // 발 디딘 자리 — 걸음은 이 점이 옮기고, 캐릭터는 그 위에서 살짝 뛴다(그림자·카메라는 바닥에 붙는다)
          const anchor = this.add.zone(cx(cur.x), by(cur.y), 1, 1);
          const place = (x: number, y: number, hop = 0) => {
            anchor.setPosition(x, y);
            shadow.setPosition(x, y - 1).setDepth(y - 0.5);
            player.setPosition(x, y - hop).setDepth(y);
          };

          // 액자 표시 — 안 본 사진은 반짝임, 본 사진은 도장(관람 화면만)
          const marks: { spark?: Phaser.GameObjects.Image; seal?: Phaser.GameObjects.Image }[] = layout.frames.map(() => ({}));
          const setSeen = (set: ReadonlySet<number> | undefined, quiet = false) => {
            if (!set) return;
            layout.frames.forEach((f, i) => {
              if (!isPhotoFrame(f)) return; // 기본 그림에는 도장이 없다
              const m = marks[i];
              const inner = frameInner(f.face);
              const fx = f.x * t + inner.x;
              const fy = f.y * t + inner.y;
              const got = set.has(f.photoId);
              if (!got && !m.spark && !m.seal) {
                m.spark = this.add.image(fx + inner.size - 1, fy + 1, 'spark').setDepth(-8990);
                if (!reducedMotion) {
                  this.tweens.add({ targets: m.spark, alpha: 0.15, scale: 0.6, duration: 620, yoyo: true, repeat: -1, delay: (i * 173) % 900, ease: 'Sine.easeInOut' });
                }
              }
              if (!got || m.seal) return;
              if (m.spark) {
                this.tweens.killTweensOf(m.spark);
                m.spark.destroy();
                m.spark = undefined;
              }
              m.seal = this.add.image(fx + inner.size - 2, fy + inner.size - 2, 'seal').setDepth(-8990);
              if (quiet || reducedMotion) return;
              m.seal.setScale(2.4);
              this.tweens.add({ targets: m.seal, scale: 1, duration: 240, ease: 'Back.easeOut' });
              const mx = fx + inner.size / 2;
              const my = fy + inner.size / 2;
              // 도장 = 중간 크기 사건: 액자가 한 번 번쩍(1번뿐 — 깜박임 기준 안), 조각 8개, "+1"이 떠오른다
              const flash = this.add.image(fx, fy, 'flash').setOrigin(0, 0).setDisplaySize(inner.size, inner.size).setAlpha(0.8).setDepth(-8988);
              this.tweens.add({ targets: flash, alpha: 0, duration: 160, ease: 'Cubic.easeOut', onComplete: () => flash.destroy() });
              const plus = this.add.image(mx, fy - 2, 'plus').setOrigin(0.5, 1).setDepth(100000);
              this.tweens.add({ targets: plus, y: fy - 18, duration: 520, ease: 'Cubic.easeOut' });
              this.tweens.add({ targets: plus, alpha: 0, duration: 220, delay: 420, onComplete: () => plus.destroy() });
              for (let k = 0; k < 8; k += 1) {
                const ang = (Math.PI * 2 * k) / 8;
                const bit = this.add.image(mx, my, 'bit').setDepth(-8985);
                this.tweens.add({
                  targets: bit, x: mx + Math.cos(ang) * 22, y: my + Math.sin(ang) * 22, alpha: 0, duration: 380, ease: 'Cubic.easeOut',
                  onComplete: () => bit.destroy(),
                });
              }
            });
          };
          setSeen(seenRef.current, true);

          const ring = this.add.image(0, 0, 'ring').setDepth(-8980).setVisible(false);
          if (!reducedMotion) this.tweens.add({ targets: ring, alpha: 0.45, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

          // 조명 아래 떠다니는 먼지 — 액자 앞 몇 곳에만
          if (!reducedMotion) {
            layout.frames.slice(0, 16).forEach((f, i) => {
              const s = standOf(f);
              for (const k of [0, 1]) {
                const mx = s.x * t + ((i * 37 + k * 53) % t);
                const my = s.y * t + ((i * 29 + k * 41) % t);
                const mote = this.add.image(mx, my, 'mote').setAlpha(0).setDepth(900000);
                this.tweens.add({
                  targets: mote, y: my - 14, alpha: 0.5, duration: 2600 + ((i * 311 + k * 977) % 1800), yoyo: true, repeat: -1,
                  delay: (i * 457 + k * 613) % 2400, ease: 'Sine.easeInOut',
                });
              }
            });
          }

          /** 눌러서 걸어가는 액자 번호 — 닿으면 사진을 연다. 다른 데로 걷기 시작하면 잊는다 */
          let openAt = -1;
          /** 액자 앞에 멈출 때 한 번 눌렸다 펴진다(발은 그대로) — 같은 자리에서 되풀이하지 않는다 */
          let poppedAt = '';
          const rest = () => {
            this.tweens.killTweensOf(player);
            player.setScale(1);
          };
          const settle = () => {
            const fi = frameAt(layout, cur);
            if (fi >= 0) {
              const f = layout.frames[fi];
              facing = OPPOSITE[f.face];
              ring.setPosition(f.x * t + t / 2, f.y * t + t / 2).setVisible(true);
              const at = `${cur.x},${cur.y}`;
              if (!reducedMotion && walked && poppedAt !== at) {
                rest();
                player.setScale(1.14, 0.86);
                this.tweens.add({ targets: player, scaleX: 1, scaleY: 1, duration: 180, ease: 'Back.easeOut', onComplete: () => player.setScale(1) });
              }
              poppedAt = at;
            } else {
              ring.setVisible(false);
              poppedAt = '';
            }
            player.setTexture(av(facing, 0));
            cb.current.onArrive?.(cur);
            // 액자를 눌러서 왔으면 사진을 바로 크게 연다
            const want = openAt;
            openAt = -1;
            if (want >= 0) {
              const s = standOf(layout.frames[want]);
              if (s.x === cur.x && s.y === cur.y) cb.current.onOpen?.(want);
            }
          };

          let held: { main: WalkDir; alt: WalkDir | null } | null = null;
          const faceTo = ([dx, dy]: WalkDir) => {
            facing = dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down';
            player.setTexture(av(facing, 0));
          };
          /** 누르고 있는 방향으로 한 칸 — 주 방향이 막히면 보조 방향. 못 가면 그쪽을 보기만 한다 */
          const heldNext = (from: GalleryPoint): GalleryPoint | null => {
            if (!held) return null;
            for (const d of [held.main, held.alt]) {
              if (!d) continue;
              const tgt = { x: from.x + d[0], y: from.y + d[1] };
              if (walkable(layout, blocked, tgt.x, tgt.y)) return tgt;
            }
            return null;
          };

          const advance = () => {
            let next = path.shift();
            if (!next) {
              moving = null;
              next = heldNext(cur) ?? undefined;
            }
            if (!next) {
              settle();
              return;
            }
            const dx = next.x - cur.x;
            const dy = next.y - cur.y;
            facing = dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down';
            foot = foot === 0 ? 1 : 0;
            player.setTexture(av(facing, foot));
            moving = next;
            walked = true;
            rest();
            ring.setVisible(false);
            const arrive = () => {
              cur = next;
              cb.current.onStep?.(cur);
              advance();
            };
            if (reducedMotion) {
              // 움직임 줄이기: 미끄러지지 않고 한 칸씩 바로 — 계속 걷기의 빠르기는 같게
              place(cx(next.x), by(next.y));
              this.time.delayedCall(140, arrive);
              return;
            }
            const fromX = anchor.x;
            const fromY = anchor.y;
            this.tweens.add({
              targets: anchor,
              x: cx(next.x),
              y: by(next.y),
              duration: 130,
              // 한 칸 가는 동안 2px 뛰었다 내려온다
              onUpdate: () => {
                const done = Math.min(1, (Math.abs(anchor.x - fromX) + Math.abs(anchor.y - fromY)) / t);
                place(anchor.x, anchor.y, Math.round(Math.sin(done * Math.PI) * 2));
              },
              onComplete: () => {
                place(cx(next.x), by(next.y));
                arrive();
              },
            });
          };

          const walkTo = (target: GalleryPoint) => {
            const from = moving ?? cur;
            const p = findPath(layout, from, target, blocked);
            if (!p) return;
            if (reducedMotion) {
              if (moving) return; // 한 칸 옮기는 중(140ms)에는 받지 않는다
              const end = p.length ? p[p.length - 1] : from;
              this.tweens.killTweensOf(anchor);
              moving = null;
              path = [];
              cur = end;
              place(cx(end.x), by(end.y));
              cb.current.onStep?.(cur);
              settle();
              return;
            }
            path = p;
            if (!moving) advance();
          };

          const hold = (main: WalkDir | null, alt: WalkDir | null = null) => {
            if (main) openAt = -1;
            const fresh = !held;
            held = main ? { main, alt } : null;
            if (!held) return;
            if (moving) {
              // 걷는 중에 새로 눌렀다 바로 떼도 한 칸은 간다 — 지금 가는 칸 다음 칸을 예약.
              // 누른 채 방향만 바꿀 때는 예약하지 않는다(손을 떼면 그 칸에서 멈춘다)
              const q = fresh ? heldNext(moving) : null;
              path = q ? [q] : [];
              return;
            }
            path = [];
            const tgt = heldNext(cur);
            if (tgt) {
              path = [tgt];
              advance();
            } else {
              faceTo(held.main);
              if (`${cur.x + held.main[0]},${cur.y + held.main[1]}` === npcKey) cb.current.onNpc?.();
            }
          };

          const setAvatar = (a: GalleryAvatar) => {
            const old = avVer;
            avVer += 1;
            paintAvatar(a);
            player.setTexture(av(facing, 0));
            for (const dir of DIRS) for (const st of [0, 1]) this.textures.remove(`av${old}-${dir}-${st}`);
          };

          this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
            if (touch.current.noTap || Math.hypot(p.upX - p.downX, p.upY - p.downY) > 14) return;
            const tx = Math.floor(p.worldX / t);
            const ty = Math.floor(p.worldY / t);
            if (npcKey && `${tx},${ty}` === npcKey) {
              cb.current.onNpc?.();
              return;
            }
            if (walls.has(`${tx},${ty}`)) {
              const fi = frameOnWall(layout, tx, ty);
              if (fi < 0) return;
              // 액자를 누르면 그 앞으로 걸어가 사진을 연다(이미 앞이면 바로)
              const s = standOf(layout.frames[fi]);
              if (!moving && s.x === cur.x && s.y === cur.y) { openAt = -1; cb.current.onOpen?.(fi); return; }
              openAt = fi;
              walkTo(s);
              return;
            }
            openAt = -1;
            walkTo({ x: tx, y: ty });
          });

          const cam = this.cameras.main;
          /** 사람이 정한 배율 — 없으면 화면에 맞춘다 */
          let userZoom: number | null = null;
          const zoomNow = () => userZoom ?? fitZoom(this.scale.width, this.scale.height, W, H, t);
          const applyCamera = () => {
            const vw = this.scale.width;
            const vh = this.scale.height;
            const z = zoomNow();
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
              cam.startFollow(anchor, true, 0.25, 0.25);
            }
          };
          applyCamera();
          this.scale.on('resize', applyCamera);
          const zoomBy = (dir: 1 | -1) => { userZoom = stepZoom(zoomNow(), dir); applyCamera(); };
          const zoomTo = (z: number, snap = false) => { userZoom = snap ? stepZoom(z, 0) : clampZoom(z); applyCamera(); };
          controllerRef.current = { walkTo: (p) => { openAt = -1; walkTo(p); }, hold, zoomBy, zoomTo, zoom: zoomNow, setAvatar, setSeen };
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

  const local = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const spread = () => {
    const [a, b] = [...touch.current.pts.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const stopJoy = () => {
    const g = touch.current;
    if (g.joy) controllerRef.current?.hold(null);
    g.joy = false;
    g.start = null;
    setJoy(null);
  };
  const lift = (e: React.PointerEvent) => {
    const g = touch.current;
    g.pts.delete(e.pointerId);
    if (g.pinch && g.pts.size < 2) {
      const ctl = controllerRef.current;
      if (ctl) ctl.zoomTo(ctl.zoom(), true);
      g.pinch = null;
    }
    if (g.start?.id === e.pointerId) stopJoy();
  };

  return (
    <>
      <div ref={hostRef} aria-hidden="true"
        style={{ position: 'absolute', inset: 0, touchAction: 'none', overflow: 'hidden', cursor: 'pointer' }}
        onPointerDown={(e) => {
          const g = touch.current;
          const p = local(e);
          if (g.pts.size === 0) g.noTap = false;
          g.pts.set(e.pointerId, p);
          if (g.pts.size === 1) {
            g.start = { id: e.pointerId, ...p };
            g.joy = false;
          } else if (g.pts.size === 2) {
            stopJoy();
            g.noTap = true;
            g.pinch = { d: spread() || 1, z: controllerRef.current?.zoom() ?? 1 };
          }
        }}
        onPointerMove={(e) => {
          const g = touch.current;
          if (!g.pts.has(e.pointerId)) return;
          const p = local(e);
          g.pts.set(e.pointerId, p);
          if (g.pinch) {
            if (g.pts.size >= 2) controllerRef.current?.zoomTo(g.pinch.z * (spread() / g.pinch.d));
            return;
          }
          if (!g.start || g.start.id !== e.pointerId) return;
          const dx = p.x - g.start.x;
          const dy = p.y - g.start.y;
          // 한번 끌기 시작하면 가운데로 조금 돌아와도 이어 간다(8px 안쪽이면 멈춤)
          const dirs = dragDirs(dx, dy, g.joy ? 8 : 14);
          if (!dirs) {
            if (g.joy) controllerRef.current?.hold(null);
          } else {
            if (!g.joy) {
              g.noTap = true; // 끌다가 제자리에서 손을 떼도 '그 자리로 가기'로 읽지 않는다
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
            }
            g.joy = true;
            controllerRef.current?.hold(dirs.main, dirs.alt);
          }
          if (g.joy) {
            const len = Math.hypot(dx, dy) || 1;
            const k = Math.min(1, JOY_R / len);
            setJoy({ x: g.start.x, y: g.start.y, dx: dx * k, dy: dy * k });
          }
        }}
        onPointerUp={lift}
        onPointerCancel={lift}
        onWheel={(e) => {
          const g = touch.current;
          const now = Date.now();
          if (!e.deltaY || now - g.wheelAt < 140) return;
          g.wheelAt = now;
          controllerRef.current?.zoomBy(e.deltaY < 0 ? 1 : -1);
        }} />
      {joy && (
        <div aria-hidden="true" style={{
          position: 'absolute', left: joy.x - JOY_R, top: joy.y - JOY_R, width: JOY_R * 2, height: JOY_R * 2, borderRadius: '50%',
          border: '2px solid rgba(255,255,255,0.55)', background: 'rgba(10,10,10,0.35)', pointerEvents: 'none',
        }}>
          <div style={{
            position: 'absolute', left: JOY_R - 14 + joy.dx, top: JOY_R - 14 + joy.dy, width: 24, height: 24, borderRadius: '50%',
            background: 'rgba(255,255,255,0.9)', border: '2px solid rgba(10,10,10,0.5)',
          }} />
        </div>
      )}
    </>
  );
}
