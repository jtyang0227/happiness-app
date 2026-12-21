/**
 * 픽셀 전시장 3D로 걷기(three.js, MIT) — 같은 전시장 자료(벽·가벽·액자)를 걸어 다니는 3D 방으로 세운다.
 * 관람 화면이 '3D로 걷기'를 켰을 때만 이 파일(과 three)을 내려받는다. 꾸미기·위에서 보기는 PixelRoom(Phaser) 그대로.
 * 그림은 전부 캔버스로 그린다(이미지 파일 없음) — 작게 그려 크게 늘리는 도트 화면이 기본, '선명하게 보기'면 기기 해상도로.
 * 조작: ↑↓ 걷기 ←→ 돌기(useRoomKeys → hold), 끌기 = 둘러보기, 누르기 = 그 자리(액자면 그 앞)로,
 *       휴대폰은 화면 왼쪽을 끌면 걷고 오른쪽을 끌면 둘러본다.
 * 시점은 둘 — 내 캐릭터 보기(third: 뒤에서 따라가는 카메라, 캐릭터는 도트 그림 4방향을 카메라 쪽으로 세운 판)와 내 눈으로 보기(1인칭).
 *   걷는 자리·조작·액자 판정은 두 시점이 같고 카메라 자리만 다르다. 벽을 등지면 카메라가 다가오고, 바짝 붙으면 캐릭터를 숨긴다.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AdditiveBlending, AmbientLight, BoxGeometry, CanvasTexture, Color, DirectionalLight, Fog, Group, InstancedMesh, LinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, NearestFilter, PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, SRGBColorSpace, Texture, Vector3, WebGLRenderer,
} from 'three';
import type { GalleryAvatar, GalleryFace, GalleryLayout, GalleryPoint } from '@happiness/api-contract';
import type { RoomController } from './PixelRoom';
import { FACE_D, FACES, artOf, findPath, isDoor, isPhotoFrame, key, partTiles, partitionsOf, solidSet, standOf, visibleWalls, walkable } from './galleryLogic';
import { AV_H, AV_W, PARTITION_COLORS, THEME_META, defaultArt, drawAvatar, drawHappy, shade } from './pixelArt';
import {
  AVATAR_H, CELL, CHASE, EYE, PART_H, WALL_H, angleGap, blockedAt, centerOf, chaseCam, chasePitch, chaseRun, clampZoom3d, frameSpot, frontFrame, holdAxes,
  spriteDir, startYaw, tileOf, turnToward, yawToward,
} from './room3dLogic';

interface Props {
  layout: GalleryLayout;
  /** photoId → 썸네일 주소 */
  photoUrls: Record<number, string>;
  /** 내 캐릭터 — 캐릭터 시점에서 보인다 */
  avatar: GalleryAvatar;
  /** 캐릭터 시점(뒤에서 따라가는 카메라). 끄면 내 눈으로 보기(1인칭) */
  third: boolean;
  /** 해피가 서 있을 칸(없으면 안 보임) */
  npc?: GalleryPoint | null;
  /** 도장 받은 사진 — 그 액자 귀퉁이에 도장 표시 */
  seen?: ReadonlySet<number>;
  /** 처음 설 칸(위에서 보기에서 걷던 자리) — 없거나 막힌 칸이면 시작 자리 */
  start?: GalleryPoint | null;
  /** 기기 해상도로 그리기(끄면 작게 그려 늘리는 도트 화면) */
  sharp: boolean;
  reducedMotion: boolean;
  controllerRef: React.MutableRefObject<RoomController | null>;
  onStep?: (p: GalleryPoint) => void;
  /** 앞에 두고 보는 액자 번호가 바뀌면(없으면 -1) */
  onNear?: (frameIndex: number) => void;
  /** 앞에 둔 액자를 눌렀다 — 사진을 크게 */
  onOpen?: (frameIndex: number) => void;
  onNpc?: () => void;
  onReady?: () => void;
  onError?: () => void;
}

const BG = '#0e0c16';
const JOY_R = 44;
const SEAL = ['.kkkk.', 'kggggk', 'kgggwk', 'kwgwgk', 'kgwggk', '.kkkk.'];
const SEAL_COLORS: Record<string, string> = { k: '#0B2A1C', g: '#00C471', w: '#FFF6D6' };
/** 캐릭터 그림 순서 — 방향마다 선 모습·걷는 발 두 장 */
const AVATAR_DIRS: GalleryFace[] = ['down', 'up', 'left', 'right'];
const AVATAR_W = (AVATAR_H * AV_W) / AV_H;

function rand(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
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

export default function PixelRoom3D({ layout, photoUrls, avatar, third, npc, seen, start, sharp, reducedMotion, controllerRef, onStep, onNear, onOpen, onNpc, onReady, onError }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cb = useRef({ onStep, onNear, onOpen, onNpc, onReady, onError });
  cb.current = { onStep, onNear, onOpen, onNpc, onReady, onError };
  const seenRef = useRef(seen);
  seenRef.current = seen;
  const sharpRef = useRef(sharp);
  sharpRef.current = sharp;
  const startRef = useRef(start);
  const avatarRef = useRef(avatar);
  avatarRef.current = avatar;
  const thirdRef = useRef(third);
  thirdRef.current = third;
  const live = useRef<{
    setSharp: (v: boolean) => void; setSeen: (s: ReadonlySet<number>) => void; setAvatar: (a: GalleryAvatar) => void; setThird: (v: boolean) => void;
  } | null>(null);
  const [joy, setJoy] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);

  useEffect(() => { live.current?.setSharp(sharp); }, [sharp]);
  useEffect(() => { if (seen) live.current?.setSeen(seen); }, [seen]);
  // 캐릭터·시점만 바뀌면 방을 새로 세우지 않는다(걷던 자리 유지)
  useEffect(() => { live.current?.setAvatar(avatar); }, [avatar]);
  useEffect(() => { live.current?.setThird(third); }, [third]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    } catch {
      cb.current.onError?.();
      return undefined;
    }
    host.appendChild(canvas);

    /** 끝날 때 지울 것(도형·재질·그림) */
    const trash: { dispose: () => void }[] = [];
    const keep = <T extends { dispose: () => void }>(x: T): T => { trash.push(x); return x; };
    let disposed = false;
    let dirty = true;

    const meta = THEME_META[layout.theme ?? 'wood'];
    const { w: GW, h: GH } = layout.grid;
    const solid = solidSet(layout);
    /** 벽·가벽 */
    const isWall = (x: number, y: number) => x < 0 || y < 0 || x >= GW || y >= GH || solid.has(key(x, y));
    // 걸을 때는 해피 칸도 막는다(겹쳐 서지 않게)
    const blocked = new Set(solid);
    if (npc) blocked.add(key(npc.x, npc.y));
    const isSolid = (x: number, y: number) => x < 0 || y < 0 || x >= GW || y >= GH || blocked.has(key(x, y));
    const partKeys = new Set(partitionsOf(layout).flatMap(p => partTiles(p)).map(t => key(t.x, t.y)));
    const tallOf = (x: number, y: number) => (partKeys.has(key(x, y)) ? PART_H : WALL_H);

    const scene = new Scene();
    scene.background = new Color(BG);
    scene.fog = new Fog(BG, 9, 34);
    const camera = new PerspectiveCamera(70, 1, 0.08, 60);
    camera.rotation.order = 'YXZ';
    scene.add(new AmbientLight('#8c86b8', 1.15));
    const sun = new DirectionalLight('#ffe9c4', 0.85);
    sun.position.set(0.5, 1, 0.3);
    scene.add(sun);

    // ── 도트 그림 ───────────────────────────────────────────────────────
    const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      if (g) draw(g, w, h);
      const t = keep(new CanvasTexture(c));
      t.magFilter = NearestFilter;
      t.minFilter = NearestFilter;
      t.generateMipmaps = false;
      t.colorSpace = SRGBColorSpace;
      return t;
    };
    const wallTex = paint(32, 96, (g, w, h) => {
      const r = rand(7);
      g.fillStyle = meta.face; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i += 1) {
        g.fillStyle = r() > 0.5 ? 'rgba(255,244,214,0.08)' : 'rgba(18,12,38,0.03)';
        g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1);
      }
      g.fillStyle = 'rgba(18,12,38,0.16)'; g.fillRect(0, 0, w, 3);
      g.fillStyle = meta.wall; g.fillRect(0, h - 6, w, 6);
      g.fillStyle = shade(meta.wall, 0.1); g.fillRect(0, h - 6, w, 1);
    });
    const partTex = paint(32, 72, (g, w, h) => {
      g.fillStyle = PARTITION_COLORS.top; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(18,12,38,0.10)'; g.fillRect(0, 0, 1, h); g.fillRect(w - 1, 0, 1, h);
      g.fillStyle = PARTITION_COLORS.side; g.fillRect(0, 0, w, 2);
      g.fillStyle = PARTITION_COLORS.edge; g.fillRect(0, h - 3, w, 3);
    });
    const floorTex = paint(64, 64, (g, w, h) => {
      const r = rand(3);
      const [a, b] = meta.floor;
      const seam = 'rgba(18,12,38,0.26)';
      if (meta.pattern === 'plank') {
        const tones = [a, b, shade(a, 0.03), shade(b, -0.03)];
        for (let row = 0; row < 4; row += 1) {
          let x = row % 2 ? -20 : 0;
          while (x < w) {
            const len = 24 + Math.floor(r() * 3) * 8;
            g.fillStyle = tones[Math.floor(r() * tones.length)]; g.fillRect(x, row * 16, len, 16);
            g.fillStyle = seam; g.fillRect(x + len - 1, row * 16, 1, 16);
            x += len;
          }
          g.fillStyle = seam; g.fillRect(0, row * 16 + 15, w, 1);
          g.fillStyle = 'rgba(255,244,214,0.10)'; g.fillRect(0, row * 16, w, 1);
        }
      } else {
        // 판석(32px 두 장씩)·타일(16px 네 장씩) — 두 톤을 엇갈려 깔고 줄눈
        const size = meta.pattern === 'slab' ? 32 : 16;
        for (let y = 0; y < h; y += size) {
          for (let x = 0; x < w; x += size) {
            g.fillStyle = ((x + y) / size) % 2 ? b : a; g.fillRect(x, y, size, size);
            g.fillStyle = 'rgba(255,244,214,0.10)'; g.fillRect(x, y, size, 1);
            g.fillStyle = seam; g.fillRect(x + size - 1, y, 1, size); g.fillRect(x, y + size - 1, size, 1);
          }
        }
      }
      g.fillStyle = meta.speck;
      for (let i = 0; i < 18; i += 1) g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1);
    });
    floorTex.wrapS = RepeatWrapping; floorTex.wrapT = RepeatWrapping;
    floorTex.repeat.set(GW / 2, GH / 2);
    const ceilTex = paint(32, 32, (g, w, h) => {
      g.fillStyle = '#1b1922'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#26232f'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h);
      g.fillStyle = '#3b3748'; g.fillRect(14, 14, 4, 4);
    });
    ceilTex.wrapS = RepeatWrapping; ceilTex.wrapT = RepeatWrapping;
    ceilTex.repeat.set(GW / 2, GH / 2);
    const doorTex = paint(32, 60, (g, w, h) => {
      g.fillStyle = '#2a2622'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#6a513c'; g.fillRect(3, 3, 12, h - 3); g.fillRect(17, 3, 12, h - 3);
      g.fillStyle = '#7d6149'; g.fillRect(3, 3, 12, 2); g.fillRect(17, 3, 12, 2);
      g.fillStyle = '#d9b25e'; g.fillRect(13, 32, 1, 4); g.fillRect(18, 32, 1, 4);
    });
    const coneTex = paint(32, 80, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, 4, 2, w / 2, 26, 62);
      grad.addColorStop(0, 'rgba(255,214,150,0.62)'); grad.addColorStop(0.45, 'rgba(255,196,128,0.30)'); grad.addColorStop(1, 'rgba(255,190,120,0)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      // 양옆은 부드럽게 사라지게 — 벽 한 칸 너비에 딱 맞춘 판이라 모서리가 보이면 안 된다
      const side = g.createLinearGradient(0, 0, w, 0);
      side.addColorStop(0, 'rgba(0,0,0,0)'); side.addColorStop(0.3, 'rgba(0,0,0,1)'); side.addColorStop(0.7, 'rgba(0,0,0,1)'); side.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-in'; g.fillStyle = side; g.fillRect(0, 0, w, h);
    });
    const poolTex = paint(48, 48, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      grad.addColorStop(0, 'rgba(255,206,140,0.40)'); grad.addColorStop(1, 'rgba(255,200,130,0)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    });
    const sealTex = paint(12, 12, (g) => {
      SEAL.forEach((row, y) => [...row].forEach((ch, x) => {
        if (!SEAL_COLORS[ch]) return;
        g.fillStyle = SEAL_COLORS[ch]; g.fillRect(x * 2, y * 2, 2, 2);
      }));
    });

    // ── 방 세우기 ───────────────────────────────────────────────────────
    const W = GW * CELL;
    const D = GH * CELL;
    const floor = new Mesh(keep(new PlaneGeometry(W, D)), keep(new MeshLambertMaterial({ map: floorTex })));
    floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, D / 2);
    scene.add(floor);
    const ceil = new Mesh(keep(new PlaneGeometry(W, D)), keep(new MeshBasicMaterial({ map: ceilTex })));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(W / 2, WALL_H, D / 2);
    scene.add(ceil);

    const blocks = (list: GalleryPoint[], height: number, tex: Texture) => {
      if (!list.length) return;
      const mesh = new InstancedMesh(keep(new BoxGeometry(CELL, height, CELL)), keep(new MeshLambertMaterial({ map: tex })), list.length);
      const m = new Matrix4();
      list.forEach((p, i) => { const [cx, cz] = centerOf(p.x, p.y); m.makeTranslation(cx, height / 2, cz); mesh.setMatrixAt(i, m); });
      mesh.instanceMatrix.needsUpdate = true;
      scene.add(mesh);
    };
    const walls = visibleWalls(layout);
    blocks(walls, WALL_H, wallTex);
    blocks([...partKeys].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; }), PART_H, partTex);

    /** 칸의 한쪽 면에 판을 붙인다 */
    const onFace = <T extends Mesh | Group>(obj: T, x: number, y: number, d: readonly [number, number], yPos: number, out = 0.02): T => {
      const [cx, cz] = centerOf(x, y);
      obj.position.set(cx + d[0] * (CELL / 2 + out), yPos, cz + d[1] * (CELL / 2 + out));
      obj.rotation.y = Math.atan2(d[0], d[1]);
      scene.add(obj);
      return obj;
    };
    const doorMat = keep(new MeshLambertMaterial({ map: doorTex }));
    const doorGeo = keep(new PlaneGeometry(CELL, 2.4));
    walls.forEach((p) => {
      if (!isDoor(layout, p.x, p.y)) return;
      FACES.forEach((face) => {
        const d = FACE_D[face];
        if (!isWall(p.x + d[0], p.y + d[1])) onFace(new Mesh(doorGeo, doorMat), p.x, p.y, d, 1.2);
      });
    });

    // ── 액자 ────────────────────────────────────────────────────────────
    const goldMat = keep(new MeshBasicMaterial({ color: '#c9a24b' }));
    const goldDark = keep(new MeshBasicMaterial({ color: '#8a6a2a' }));
    const coneMat = keep(new MeshBasicMaterial({ map: coneTex, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    const poolMat = keep(new MeshBasicMaterial({ map: poolTex, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    const sealMat = keep(new MeshBasicMaterial({ map: sealTex, transparent: true, alphaTest: 0.5 }));
    const coneGeo = keep(new PlaneGeometry(CELL, 2.7));
    const poolGeo = keep(new PlaneGeometry(2.2, 2.2));
    const backGeo = keep(new BoxGeometry(1, 1, 0.06));
    const lipGeo = keep(new BoxGeometry(1, 1, 0.02));
    const picGeo = keep(new PlaneGeometry(1, 1));
    const sealGeo = keep(new PlaneGeometry(0.2, 0.2));

    const spots = layout.frames.map(f => frameSpot(f, isSolid));
    const frames = layout.frames.map((f, i) => {
      const s = spots[i];
      const cone = onFace(new Mesh(coneGeo, coneMat), f.x, f.y, s.d, tallOf(f.x, f.y) - 1.45, 0.012);
      cone.renderOrder = 1;
      const pool = new Mesh(poolGeo, poolMat);
      const [sx, sz] = centerOf(f.x + s.d[0], f.y + s.d[1]);
      pool.rotation.x = -Math.PI / 2; pool.position.set(sx, 0.012, sz); pool.renderOrder = 1;
      scene.add(pool);
      const mat = keep(new MeshBasicMaterial({ color: '#2a2732' }));
      const group = new Group();
      const back = new Mesh(backGeo, goldMat);
      const lip = new Mesh(lipGeo, goldDark);
      lip.position.z = -0.04;
      const pic = new Mesh(picGeo, mat);
      pic.position.z = 0.032;
      const seal = new Mesh(sealGeo, sealMat);
      seal.visible = false;
      group.add(lip, back, pic, seal);
      onFace(group, f.x, f.y, s.d, 1.55, 0.05);
      return { photoId: f.photoId, mat, back, lip, pic, seal, w: 1, h: 1 };
    });
    const placeSeal = (f: typeof frames[number]) => f.seal.position.set(f.w / 2 - 0.02, -f.h / 2 + 0.02, 0.07);
    frames.forEach(placeSeal);

    /** photoId → 도트로 줄인 그림·원본·가로세로 비 */
    const photos = new Map<number, { dot: Texture; full: Texture; ratio: number }>();
    const applyPhoto = (f: typeof frames[number]) => {
      const p = photos.get(f.photoId);
      if (!p) return;
      f.w = p.ratio >= 1 ? 1.0 : 0.86 * p.ratio;
      f.h = p.ratio >= 1 ? 1.0 / p.ratio : 0.86;
      f.pic.scale.set(f.w, f.h, 1);
      f.back.scale.set(f.w + 0.12, f.h + 0.12, 1);
      f.lip.scale.set(f.w + 0.18, f.h + 0.18, 1);
      placeSeal(f);
      f.mat.map = sharpRef.current ? p.full : p.dot;
      f.mat.color.set('#ffffff');
      f.mat.needsUpdate = true;
    };
    // 기본 그림 — 사진을 걸기 전 자리(도트 그림 그대로, 정사각형)
    const arts = new Map<number, Texture>();
    frames.forEach((f, i) => {
      if (isPhotoFrame(layout.frames[i])) return;
      const k = artOf(layout.frames[i]);
      if (!arts.has(k)) arts.set(k, paint(12, 12, g => g.drawImage(defaultArt(k), 0, 0)));
      f.mat.map = arts.get(k) || null;
      f.mat.color.set('#ffffff');
      f.mat.needsUpdate = true;
    });
    [...new Set(layout.frames.filter(isPhotoFrame).map(f => f.photoId))].forEach((id) => {
      const url = photoUrls[id];
      if (!url) return;
      loadImage(url).then((img) => {
        if (disposed) return;
        const ratio = img.width / img.height || 1;
        const dot = paint(64, Math.max(1, Math.round(64 / ratio)), (g, w, h) => g.drawImage(img, 0, 0, w, h));
        const full = keep(new Texture(img));
        full.colorSpace = SRGBColorSpace; full.minFilter = LinearFilter; full.generateMipmaps = false; full.needsUpdate = true;
        photos.set(id, { dot, full, ratio });
        frames.forEach((f) => { if (f.photoId === id) applyPhoto(f); });
        dirty = true;
      }).catch(() => { /* 못 읽은 사진(다른 사이트 사진 등)은 빈 액자로 둔다 */ });
    });

    /** 새로 받은 도장은 한 번 튄다 */
    const pops: { f: typeof frames[number]; t: number }[] = [];
    let shown = new Set<number>(seenRef.current ?? []);
    const applySeen = (next: ReadonlySet<number>, first = false) => {
      frames.forEach((f) => {
        const on = next.has(f.photoId);
        if (on && !f.seal.visible && !first && !shown.has(f.photoId) && !reducedMotion) pops.push({ f, t: 0 });
        f.seal.visible = on;
        f.seal.scale.setScalar(1);
      });
      shown = new Set(next);
      dirty = true;
    };
    applySeen(shown, true);

    // ── 해피 ────────────────────────────────────────────────────────────
    let happy: Mesh | null = null;
    if (npc) {
      const tex = paint(24, 28, g => drawHappy(g, 0, 0, 2));
      happy = new Mesh(keep(new PlaneGeometry(0.78, 0.91)), keep(new MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5 })));
      const [hx, hz] = centerOf(npc.x, npc.y);
      happy.position.set(hx, 0.455, hz);
      scene.add(happy);
    }

    // ── 내 캐릭터(캐릭터 시점에서만 보인다) ─────────────────────────────
    // 방향 4 × 걷는 발 2 = 여덟 장. 그림자 줄(반투명)은 alphaTest에 걸러지고 바닥 그림자는 따로 깐다
    const bodyTex = AVATAR_DIRS.flatMap(() => [0, 1].map(() => paint(AV_W * 2, AV_H * 2, () => { /* paintBody가 그린다 */ })));
    const paintBody = (a: GalleryAvatar) => {
      AVATAR_DIRS.forEach((dir, d) => ([0, 1] as const).forEach((st) => {
        const tex = bodyTex[d * 2 + st];
        const c = tex.image as HTMLCanvasElement;
        const g = c.getContext('2d');
        if (!g) return;
        g.clearRect(0, 0, c.width, c.height);
        drawAvatar(g, a, dir, st, 0, 0, 2);
        tex.needsUpdate = true;
      }));
      dirty = true;
    };
    paintBody(avatarRef.current);
    const bodyMat = keep(new MeshBasicMaterial({ map: bodyTex[2], alphaTest: 0.5 }));
    const body = new Mesh(keep(new PlaneGeometry(AVATAR_W, AVATAR_H)), bodyMat);
    body.visible = false;
    scene.add(body);
    const shadowTex = paint(16, 16, (g) => {
      g.fillStyle = 'rgba(18,12,38,0.42)';
      [[5, 6], [3, 10], [2, 12], [2, 12], [3, 10], [5, 6]].forEach(([x, w], i) => g.fillRect(x, 5 + i, w, 1));
    });
    const shadow = new Mesh(keep(new PlaneGeometry(0.9, 0.9)), keep(new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })));
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 2;
    shadow.visible = false;
    scene.add(shadow);

    // ── 걷기 ────────────────────────────────────────────────────────────
    let vw = 1;
    let vh = 1;
    const from = startRef.current && walkable(layout, blocked, startRef.current.x, startRef.current.y) ? startRef.current : layout.spawn;
    /** yaw·pitch = 보는 쪽(두 시점 공통). face = 캐릭터가 향한 쪽, dist·run = 카메라가 물러서려는·실제로 물러선 거리, step·hop = 걷는 발·통통 */
    const me = { x: 0, z: 0, yaw: startYaw(layout, from, isSolid), pitch: 0, bob: 0, face: 0, dist: CHASE.far as number, run: 0, step: 0 as 0 | 1, hop: 0 };
    [me.x, me.z] = centerOf(from.x, from.y);
    me.face = me.yaw;
    if (thirdRef.current) me.run = chaseRun(isWall, me.x, me.z, me.yaw, Math.cos(chasePitch(0)) * me.dist);
    const held = { fwd: 0, rot: 0 };
    const stick = { x: 0, y: 0, on: false };
    /** 걸어갈 길 — 남은 점들, 다 가면 yaw 쪽을 본다(없으면 그대로) */
    let route: { points: [number, number][]; yaw: number | null } | null = null;
    let zoom = 1;
    let walking = false;
    let tile = tileOf(me.x, me.z);
    let near = -1;
    /** 눌러서 걸어가는 액자 번호 — 그 앞에 서면 사진을 연다. 다른 데로 움직이면 잊는다 */
    let openAt = -1;

    const goTile = (p: GalleryPoint) => {
      openAt = -1;
      const path = findPath(layout, tileOf(me.x, me.z), p, blocked);
      if (!path) return;
      route = { points: path.map(t => centerOf(t.x, t.y)), yaw: null };
    };
    const goFrame = (i: number) => {
      const f = layout.frames[i];
      if (!f) return;
      const path = findPath(layout, tileOf(me.x, me.z), standOf(f), blocked);
      if (!path) return;
      route = { points: [...path.map(t => centerOf(t.x, t.y)), spots[i].view], yaw: spots[i].yaw };
    };

    const step = (dt: number) => {
      let fwd = held.fwd;
      let side = 0;
      if (stick.on) { fwd -= stick.y; side += stick.x; }
      if (fwd || side || held.rot) { route = null; openAt = -1; }
      me.yaw += held.rot * 2.2 * dt;

      let vx = 0;
      let vz = 0;
      if (route && route.points.length) {
        const [tx, tz] = route.points[0];
        const dx = tx - me.x;
        const dz = tz - me.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.08) route.points.shift();
        else {
          vx = (dx / dist) * 3.0; vz = (dz / dist) * 3.0;
          me.yaw = turnToward(me.yaw, yawToward(dx, dz), 4.5 * dt);
        }
      } else if (route) {
        // 도착 — 액자를 바라본다
        if (route.yaw === null) route = null;
        else {
          // 가로 화면은 고개를 조금 숙인다 — 액자가 위로 올라와 아래 카드에 가리지 않게
          const tilt = vw > vh ? -0.13 : 0;
          me.yaw = turnToward(me.yaw, route.yaw, 4.5 * dt);
          me.face = turnToward(me.face, route.yaw, 12 * dt);
          me.pitch += (tilt - me.pitch) * Math.min(1, 6 * dt);
          if (angleGap(route.yaw, me.yaw) < 0.01 && Math.abs(me.pitch - tilt) < 0.01) {
            me.pitch = tilt; route = null;
            // 액자를 눌러서 왔으면 사진을 바로 크게 연다
            const want = openAt;
            openAt = -1;
            if (want >= 0) cb.current.onOpen?.(want);
          }
        }
      } else if (fwd || side) {
        const len = Math.max(1, Math.hypot(fwd, side));
        const f = fwd / len;
        const s = side / len;
        vx = (-Math.sin(me.yaw) * f + Math.cos(me.yaw) * s) * 3.4;
        vz = (-Math.cos(me.yaw) * f - Math.sin(me.yaw) * s) * 3.4;
      }
      walking = false;
      if (vx || vz) {
        // 캐릭터는 걷는 쪽을 본다 — 뒤로 걸으면 얼굴이 보인다
        me.face = turnToward(me.face, yawToward(vx, vz), 12 * dt);
        const nx = me.x + vx * dt;
        const nz = me.z + vz * dt;
        const bx = me.x;
        const bz = me.z;
        if (!blockedAt(isSolid, nx, me.z)) me.x = nx;
        if (!blockedAt(isSolid, me.x, nz)) me.z = nz;
        walking = me.x !== bx || me.z !== bz;
        if (walking) me.bob += dt * 9;
        // 길을 따라가다 막히면(있을 수 없지만) 멈춘다 — 벽에 대고 계속 걷지 않게
        if (!walking && route) { route = null; openAt = -1; }
      }
      const t = tileOf(me.x, me.z);
      if (t.x !== tile.x || t.y !== tile.y) { tile = t; cb.current.onStep?.(t); }
      const n = frontFrame(spots, me.x, me.z, me.yaw);
      if (n !== near) { near = n; cb.current.onNear?.(n); }
      me.step = walking && Math.sin(me.bob) > 0 ? 1 : 0;
      me.hop = walking && !reducedMotion ? Math.abs(Math.sin(me.bob)) * 0.05 : 0;
      if (thirdRef.current) {
        // 액자를 앞에 두면 카메라가 다가선다(사진이 크게 보이게). 벽에 막히면 바로 당기고, 트이면 천천히 물러선다
        const want = near >= 0 ? CHASE.near : CHASE.far;
        me.dist = reducedMotion || Math.abs(want - me.dist) < 0.01 ? want : me.dist + (want - me.dist) * Math.min(1, 5 * dt);
        const room = chaseRun(isWall, me.x, me.z, me.yaw, Math.cos(chasePitch(me.pitch)) * me.dist);
        me.run = room < me.run || reducedMotion || room - me.run < 0.01 ? room : me.run + (room - me.run) * Math.min(1, 8 * dt);
      }

      if (happy) happy.rotation.y = me.yaw;
      for (let i = pops.length - 1; i >= 0; i -= 1) {
        const p = pops[i];
        p.t += dt;
        const k = Math.min(1, p.t / 0.28);
        // 크게 찍혔다가 제자리로
        p.f.seal.scale.setScalar(k < 1 ? 1 + 0.9 * Math.sin(k * Math.PI) * (1 - k * 0.4) : 1);
        dirty = true;
        if (k >= 1) pops.splice(i, 1);
      }
    };

    // ── 그리기 ──────────────────────────────────────────────────────────
    const resize = () => {
      vw = Math.max(1, host.clientWidth);
      vh = Math.max(1, host.clientHeight);
      const isSharp = sharpRef.current;
      const scale = isSharp ? 1 / Math.min(window.devicePixelRatio || 1, 2) : Math.max(1, Math.round(Math.min(vw, vh) / 200));
      renderer.setSize(Math.round(vw / scale), Math.round(vh / scale), false);
      canvas.style.imageRendering = isSharp ? 'auto' : 'pixelated';
      camera.aspect = vw / vh;
      camera.fov = vw < vh ? 96 : 68; // 세로 화면은 넓게 — 액자가 가로로 잘리지 않게
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      dirty = true;
    };
    const place = () => {
      if (thirdRef.current) {
        const cam = chaseCam(me.x, me.z, me.yaw, me.pitch, me.run);
        camera.position.set(cam.x, cam.y, cam.z);
        camera.rotation.set(cam.pitch, me.yaw, 0);
        body.visible = cam.show;
        shadow.visible = cam.show;
        // 발이 바닥에 닿게 — 그림 맨 아랫줄은 (걸러진) 그림자 줄이다
        body.position.set(me.x, AVATAR_H / 2 - AVATAR_H / AV_H + me.hop, me.z);
        body.rotation.y = me.yaw;
        shadow.position.set(me.x, 0.016, me.z);
        const map = bodyTex[AVATAR_DIRS.indexOf(spriteDir(me.face, me.yaw)) * 2 + me.step];
        if (bodyMat.map !== map) bodyMat.map = map;
      } else {
        const bob = reducedMotion ? 0 : Math.sin(me.bob) * 0.025;
        camera.position.set(me.x, EYE + bob, me.z);
        camera.rotation.set(me.pitch, me.yaw, 0);
        body.visible = false;
        shadow.visible = false;
      }
      camera.updateMatrixWorld();
    };
    const drawn: Record<keyof typeof me, number> = { x: NaN, z: NaN, yaw: NaN, pitch: NaN, bob: NaN, face: NaN, dist: NaN, run: NaN, step: NaN, hop: NaN };
    const fields = Object.keys(drawn) as (keyof typeof me)[];
    let last = performance.now();
    let ready = false;
    renderer.setAnimationLoop((now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      // 달라진 것이 없으면 다시 그리지 않는다(가만히 서 있을 때 배터리)
      if (!dirty && fields.every(k => drawn[k] === me[k])) return;
      Object.assign(drawn, me);
      dirty = false;
      place();
      renderer.render(scene, camera);
      if (!ready) { ready = true; cb.current.onReady?.(); }
    });
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    const setZoom = (z: number) => {
      zoom = clampZoom3d(z);
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      dirty = true;
    };

    // ── 누른 곳으로 ─────────────────────────────────────────────────────
    const ray = new Vector3();
    const tap = (px: number, py: number) => {
      place();
      ray.set((px / vw) * 2 - 1, -(py / vh) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
      let prev = tileOf(camera.position.x, camera.position.z);
      for (let t = 0.2; t < 40; t += 0.08) {
        const x = camera.position.x + ray.x * t;
        const y = camera.position.y + ray.y * t;
        const z = camera.position.z + ray.z * t;
        if (y >= WALL_H) return;
        if (happy && y < 1.1 && Math.hypot(x - happy.position.x, z - happy.position.z) < 0.42) { cb.current.onNpc?.(); return; }
        const at = tileOf(x, z);
        if (isWall(at.x, at.y)) {
          if (y >= tallOf(at.x, at.y)) { prev = at; continue; } // 가벽 위로 넘어가는 시선
          // 벽을 눌렀다 — 그 면에 걸린 액자가 있으면 그 앞으로 가서 사진을 연다(이미 그 앞이면 바로)
          const i = layout.frames.findIndex((f) => { const s = standOf(f); return f.x === at.x && f.y === at.y && s.x === prev.x && s.y === prev.y; });
          if (i >= 0 && i === near && !route) { openAt = -1; cb.current.onOpen?.(i); }
          else if (i >= 0) { goFrame(i); openAt = route ? i : -1; }
          return;
        }
        if (y <= 0) { goTile(at); return; }
        prev = at;
      }
    };

    // ── 입력(끌기·누르기) ───────────────────────────────────────────────
    type Ptr = { kind: 'stick' | 'look'; x0: number; y0: number; x: number; y: number; t: number; moved: boolean };
    const ptrs = new Map<number, Ptr>();
    const local = (e: PointerEvent) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = local(e);
      const hasStick = [...ptrs.values()].some(v => v.kind === 'stick');
      const kind = e.pointerType === 'touch' && p.x < vw / 2 && !hasStick ? 'stick' : 'look';
      ptrs.set(e.pointerId, { kind, x0: p.x, y0: p.y, x: p.x, y: p.y, t: performance.now(), moved: false });
      try { canvas.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
    };
    const move = (e: PointerEvent) => {
      const s = ptrs.get(e.pointerId);
      if (!s) return;
      const p = local(e);
      if (!s.moved && Math.hypot(p.x - s.x0, p.y - s.y0) > 8) s.moved = true;
      if (s.moved && s.kind === 'stick') {
        const dx = p.x - s.x0;
        const dy = p.y - s.y0;
        const len = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, JOY_R / len);
        stick.on = true; stick.x = (dx * k) / JOY_R; stick.y = (dy * k) / JOY_R;
        setJoy({ x: s.x0, y: s.y0, dx: dx * k, dy: dy * k });
      } else if (s.moved) {
        const k = (e.pointerType === 'touch' ? 0.006 : 0.004) / zoom;
        me.yaw -= (p.x - s.x) * k;
        me.pitch = Math.max(-0.9, Math.min(0.9, me.pitch - (p.y - s.y) * k));
        route = null;
      }
      s.x = p.x; s.y = p.y;
    };
    const up = (e: PointerEvent) => {
      const s = ptrs.get(e.pointerId);
      if (!s) return;
      ptrs.delete(e.pointerId);
      if (s.kind === 'stick') { stick.on = false; stick.x = 0; stick.y = 0; setJoy(null); }
      if (e.type === 'pointerup' && !s.moved && performance.now() - s.t < 500) tap(s.x, s.y);
    };
    let wheelAt = 0;
    const wheel = (e: WheelEvent) => {
      const now = Date.now();
      if (!e.deltaY || now - wheelAt < 140) return;
      wheelAt = now;
      setZoom(zoom + (e.deltaY < 0 ? 0.5 : -0.5));
    };
    const lost = (e: Event) => { e.preventDefault(); cb.current.onError?.(); };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: true });
    canvas.addEventListener('webglcontextlost', lost);

    controllerRef.current = {
      walkTo: (p) => {
        const i = layout.frames.findIndex((f) => { const s = standOf(f); return s.x === p.x && s.y === p.y; });
        openAt = -1;
        if (i >= 0) goFrame(i); else goTile(p);
      },
      walkToFrame: (i) => { openAt = -1; goFrame(i); },
      hold: (main, alt) => { const a = holdAxes(main, alt ?? null); held.fwd = a.fwd; held.rot = a.rot; },
      zoomBy: dir => setZoom(zoom + dir * 0.5),
      zoomTo: z => setZoom(z),
      zoom: () => zoom,
      setAvatar: paintBody,
      setSeen: s => applySeen(s),
    };
    live.current = {
      setSharp: () => { frames.forEach(applyPhoto); resize(); },
      setSeen: s => applySeen(s),
      setAvatar: paintBody,
      // 캐릭터 시점을 켜면 카메라가 머리 자리에서 뒤로 물러선다(step이 run을 키운다)
      setThird: (v) => { if (!v) me.run = 0; dirty = true; },
    };

    return () => {
      disposed = true;
      controllerRef.current = null;
      live.current = null;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('webglcontextlost', lost);
      trash.forEach(t => t.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      setJoy(null);
    };
  }, [layout, photoUrls, npc, reducedMotion, controllerRef]);

  return (
    <>
      <div ref={hostRef} aria-hidden="true"
        style={{ position: 'absolute', inset: 0, touchAction: 'none', overflow: 'hidden', cursor: 'grab', background: BG }} />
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
