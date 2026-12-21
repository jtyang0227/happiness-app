/**
 * 픽셀 전시장 그림 — 외부 에셋 없이 canvas 2D로 도트를 찍는다(Phaser 텍스처·꾸미기 미리보기 공용).
 * 캐릭터·해피는 우리가 직접 그린 모양이다(기존 게임 캐릭터를 따라 하지 않는다).
 */
import type { GalleryAvatar, GalleryFace, GalleryLayout, GalleryTheme } from '@happiness/api-contract';
import { HALLS, key, partitionsOf, solidSet, standOf, visibleWalls, wallSet } from './galleryLogic';

export const TILE = 32;
/** 캐릭터 도트 칸 수(가로×세로) */
export const AV_W = 12;
export const AV_H = 16;

export const HAIR_COLORS = ['#2B2118', '#5A3A22', '#A0682D', '#D9B26A', '#8C8C8C', '#E7E2D6', '#B5413B', '#3E5C9A'];
export const SKIN_COLORS = ['#F6D9C4', '#EBC3A1', '#D39B74', '#A86B49', '#6E4630'];
export const OUTFIT_COLORS = ['#2F2F2F', '#E8E4DA', '#C9473F', '#E3A93B', '#4E8C5B', '#3F6FB0', '#8A5BA8', '#E58FA6'];
export const HAIR_NAMES = ['짧은 머리', '단발', '긴 머리', '삐죽 머리', '올림 머리', '모자'];
export const OUTFIT_NAMES = ['반팔', '후드', '멜빵', '원피스', '재킷'];
export const SKIN_NAMES = ['밝은 피부 1', '밝은 피부 2', '중간 피부', '어두운 피부 1', '어두운 피부 2'];
export const COLOR_NAMES = ['먹색', '갈색', '밤색', '금색', '회색', '흰색', '빨간색', '파란색'];
export const OUTFIT_COLOR_NAMES = ['검정', '아이보리', '빨강', '노랑', '초록', '파랑', '보라', '분홍'];

/** 캐릭터 종류 — 0은 사람(머리·옷 고르기), 1부터는 우리가 그린 작은 동물(털 색·목도리 색 고르기) */
export const KIND_NAMES = ['사람', '토끼', '곰', '고양이', '강아지', '햄스터', '다람쥐', '여우', '판다', '펭귄', '병아리', '개구리', '코알라'];
export const FUR_COLORS = ['#F4E9D2', '#FAFAF7', '#C89B6D', '#A9ADB5', '#F6D66B', '#F5B8C4', '#A8DCC4', '#A9CDEF'];
export const FUR_NAMES = ['크림', '흰색', '갈색', '회색', '노랑', '분홍', '민트', '하늘'];

export const THEME_META: Record<GalleryTheme, { label: string; floor: [string, string]; speck: string; wallTop: string; wall: string; edge: string }> = {
  wood: { label: '나무', floor: ['#9C6B43', '#93633D'], speck: '#7E5434', wallTop: '#5A524A', wall: '#37322D', edge: '#231F1B' },
  stone: { label: '돌', floor: ['#8E8F94', '#86878C'], speck: '#6F7075', wallTop: '#55565C', wall: '#36373C', edge: '#222327' },
  mint: { label: '민트', floor: ['#9CC9B5', '#93C0AC'], speck: '#7FAE99', wallTop: '#4F6A60', wall: '#33453F', edge: '#1F2B27' },
  night: { label: '밤', floor: ['#2C3142', '#282C3C'], speck: '#1F2331', wallTop: '#3C3F4C', wall: '#1E202A', edge: '#111219' },
};

const INK = '#1E1E1E';
const FRAME_GOLD = '#E8D9B0';
const SHIRT = '#E8E4DA';
const PANTS = '#3A3F4A';

export function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  const r = c((n >> 16) & 255);
  const g = c((n >> 8) & 255);
  const b = c(n & 255);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

type Px = (x: number, y: number, w: number, h: number, color: string) => void;

function pen(ctx: CanvasRenderingContext2D, ox: number, oy: number, s: number): Px {
  return (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x * s, oy + y * s, w * s, h * s);
  };
}

/**
 * 캐릭터 한 장 — 12×16 도트를 s배로. dir은 바라보는 쪽(down = 앞), step 0/1은 걷는 발.
 */
export function drawAvatar(ctx: CanvasRenderingContext2D, a: GalleryAvatar, dir: GalleryFace, step: 0 | 1, ox = 0, oy = 0, s = 2) {
  if (a.kind) {
    drawAnimal(ctx, a, dir, step, ox, oy, s);
    return;
  }
  const px = pen(ctx, ox, oy, s);
  const hair = HAIR_COLORS[a.hair === 5 ? a.outfitColor : a.hairColor] ?? HAIR_COLORS[0];
  const hairDark = shade(hair, -0.12);
  const skin = SKIN_COLORS[a.skin] ?? SKIN_COLORS[1];
  const cloth = OUTFIT_COLORS[a.outfitColor] ?? OUTFIT_COLORS[0];
  const clothDark = shade(cloth, -0.14);
  const side = dir === 'left' || dir === 'right';
  const back = dir === 'up';

  // 그림자
  px(3, 15, 6, 1, 'rgba(0,0,0,0.25)');

  // 다리·신발 — 걷는 발은 한쪽만 들린다
  const lift = step === 1 ? 1 : 0;
  if (side) {
    px(5, 13, 2, 2 - lift, PANTS);
    px(5, 15 - lift, 2, 1, INK);
  } else {
    px(4, 13, 2, 2 - lift, PANTS);
    px(4, 15 - lift, 2, 1, INK);
    px(6, 13, 2, 2, PANTS);
    px(6, 15, 2, 1, INK);
  }

  // 몸
  const bx = side ? 4 : 3;
  const bw = side ? 4 : 6;
  if (a.outfit === 2) {
    // 멜빵 — 셔츠 위에 바지 천
    px(bx, 8, bw, 2, SHIRT);
    px(bx, 10, bw, 3, cloth);
    if (!side) { px(4, 8, 1, 2, cloth); px(7, 8, 1, 2, cloth); }
  } else if (a.outfit === 3) {
    // 원피스 — 아래로 넓어진다
    px(bx, 8, bw, 3, cloth);
    px(side ? 3 : 2, 11, side ? 6 : 8, 2, cloth);
    px(side ? 3 : 2, 12, side ? 6 : 8, 1, clothDark);
  } else {
    px(bx, 8, bw, 5, cloth);
    px(bx, 12, bw, 1, clothDark);
    if (a.outfit === 4 && !back && !side) px(5, 8, 2, 4, SHIRT);          // 재킷 앞섶
    if (a.outfit === 1 && !side) px(4, 11, 4, 1, clothDark);              // 후드 주머니
  }

  // 팔
  const longSleeve = a.outfit === 1 || a.outfit === 4;
  const armColor = longSleeve ? cloth : skin;
  if (side) {
    const ax = dir === 'left' ? 5 : 6;
    px(ax, 8, 1, 1, cloth);
    px(ax, 9, 1, 2 + (step ? 0 : 1), armColor);
    px(ax, 11 + (step ? 0 : 1), 1, 1, skin);
  } else {
    px(2, 8, 1, 1, cloth);
    px(9, 8, 1, 1, cloth);
    px(2, 9, 1, 2, armColor);
    px(9, 9, 1, 2, armColor);
    px(2, 11, 1, 1, skin);
    px(9, 11, 1, 1, skin);
  }

  // 머리
  px(3, 2, 6, 6, skin);
  px(3, 7, 6, 1, shade(skin, -0.08));
  if (back) {
    px(3, 1, 6, 6, hair);
    px(3, 6, 6, 1, hairDark);
  } else if (side) {
    const eye = dir === 'left' ? 4 : 7;
    px(eye, 5, 1, 1, INK);
  } else {
    px(4, 5, 1, 1, INK);
    px(7, 5, 1, 1, INK);
    px(5, 6, 2, 1, shade(skin, -0.18));
  }

  // 머리카락
  const hx = side && dir === 'left' ? 1 : 0;
  switch (a.hair) {
    case 1: // 단발
      px(2, 1, 8, 2, hair);
      if (!back) { px(2, 3, 1, 4, hair); px(9, 3, 1, 4, hair); }
      if (side) px(dir === 'left' ? 7 : 3, 3, 2, 3, hair);
      break;
    case 2: // 긴 머리
      px(2, 1, 8, 2, hair);
      if (!back) { px(2, 3, 1, 7, hair); px(9, 3, 1, 7, hair); }
      else px(3, 7, 6, 3, hair);
      if (side) px(dir === 'left' ? 7 : 3, 3, 2, 6, hair);
      break;
    case 3: // 삐죽
      px(3, 1, 6, 2, hair);
      px(3, 0, 1, 1, hair); px(5, 0, 1, 1, hair); px(7, 0, 1, 1, hair);
      if (side) px(dir === 'left' ? 7 : 3, 3, 2, 1, hair);
      break;
    case 4: // 올림
      px(3, 1, 6, 2, hair);
      px(5 - hx, 0, 2, 1, hairDark);
      if (!back && !side) { px(3, 3, 1, 1, hair); px(8, 3, 1, 1, hair); }
      if (side) px(dir === 'left' ? 7 : 3, 3, 2, 2, hair);
      break;
    case 5: // 모자(옷 색)
      px(2, 1, 8, 2, hair);
      if (!back) px(side ? (dir === 'left' ? 1 : 4) : 2, 3, side ? 7 : 8, 1, hairDark);
      break;
    default: // 짧은 머리
      px(3, 1, 6, 2, hair);
      if (!back && !side) { px(3, 3, 1, 1, hair); px(8, 3, 1, 1, hair); }
      if (side) px(dir === 'left' ? 7 : 3, 3, 2, 2, hair);
  }
}

const BLUSH = '#F2A9A0';
const BEAK = '#F0A03C';
const WHITE = '#FAFAF7';

/**
 * 작은 동물 캐릭터 — 큰 머리에 작은 몸(12×16 도트). 종류마다 귀·얼굴·무늬만 다르다.
 * 옆모습은 얼굴을 한 칸 밀어 그린다(두 눈이 다 보이는 비스듬한 모습), 뒷모습은 얼굴 없이 꼬리.
 */
function drawAnimal(ctx: CanvasRenderingContext2D, a: GalleryAvatar, dir: GalleryFace, step: 0 | 1, ox: number, oy: number, s: number) {
  const px = pen(ctx, ox, oy, s);
  const kind = a.kind ?? 1;
  const fur = FUR_COLORS[a.fur ?? 0] ?? FUR_COLORS[0];
  const dark = shade(fur, -0.16);
  const light = shade(fur, 0.08);
  const scarf = OUTFIT_COLORS[a.outfitColor] ?? OUTFIT_COLORS[2];
  const back = dir === 'up';
  const fx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
  const panda = kind === 8;
  const bird = kind === 9 || kind === 10;
  const limb = panda ? INK : dark;
  const foot = bird ? BEAK : limb;

  px(3, 15, 6, 1, 'rgba(0,0,0,0.25)');

  // 발 — 걷는 발은 한쪽만 내린다
  if (step === 0) { px(4, 14, 2, 1, foot); px(6, 14, 2, 1, foot); }
  else if (fx) px(5 + fx, 14, 2, 1, foot);
  else px(6, 14, 2, 1, foot);

  // 꼬리(뒤·옆)
  if (back || fx) {
    const tx = back ? 5 : fx < 0 ? 9 : 1;
    if (kind === 6) { px(back ? 4 : tx - (fx < 0 ? 0 : 1), 8, back ? 4 : 3, 5, dark); px(back ? 5 : tx - (fx < 0 ? 0 : 1) + 1, 9, 1, 3, light); } // 다람쥐 큰 꼬리
    else if (kind === 7) { px(tx, 11, 2, 2, dark); px(tx + (fx < 0 ? 1 : 0), 11, 1, 1, WHITE); } // 여우 흰 끝
    else if (kind === 1) px(tx, 12, 2, 1, WHITE); // 토끼 솜꼬리
    else if (!bird && kind !== 11) px(tx, 12, 2, 1, limb);
  }

  // 몸·팔
  px(3, 10, 6, 4, fur);
  px(2, 11, 1, 2, limb);
  px(9, 11, 1, 2, limb);
  if (!back) px(4 + fx, 11, 4, 3, kind === 9 || kind === 7 ? WHITE : light); // 배
  px(3, 13, 6, 1, dark);
  // 목도리
  px(3, 10, 6, 1, scarf);
  if (!back) px(7 + fx, 11, 1, 1, shade(scarf, -0.14));

  // 귀·머리 위 — 머리(3~9줄)보다 먼저 그려 머리에 가려지게 한다
  const earIn = BLUSH;
  switch (kind) {
    case 1: // 토끼 — 긴 귀
      px(3, 0, 2, 4, fur); px(7, 0, 2, 4, fur);
      if (!back) { px(3, 1, 1, 2, earIn); px(8, 1, 1, 2, earIn); }
      break;
    case 2: // 곰 — 둥근 귀
      px(1, 2, 3, 2, fur); px(8, 2, 3, 2, fur);
      if (!back) { px(2, 2, 1, 1, dark); px(9, 2, 1, 1, dark); }
      break;
    case 3: // 고양이 — 뾰족한 귀
      px(1, 2, 3, 2, fur); px(8, 2, 3, 2, fur); px(1, 1, 1, 1, fur); px(10, 1, 1, 1, fur);
      if (!back) { px(2, 2, 1, 1, earIn); px(9, 2, 1, 1, earIn); }
      break;
    case 4: // 강아지 — 처진 귀
      px(0, 4, 2, 5, dark); px(10, 4, 2, 5, dark);
      break;
    case 5: // 햄스터 — 작은 귀
      px(2, 2, 2, 1, dark); px(8, 2, 2, 1, dark);
      break;
    case 6: // 다람쥐 — 작고 뾰족한 귀
      px(2, 1, 2, 2, dark); px(8, 1, 2, 2, dark);
      break;
    case 7: // 여우 — 큰 귀에 검은 끝
      px(1, 0, 2, 4, fur); px(9, 0, 2, 4, fur); px(1, 0, 2, 1, INK); px(9, 0, 2, 1, INK);
      break;
    case 8: // 판다 — 검은 귀
      px(1, 2, 3, 2, INK); px(8, 2, 3, 2, INK);
      break;
    case 10: // 병아리 — 머리 깃
      px(5, 2, 2, 1, dark); px(6, 1, 1, 1, dark);
      break;
    case 11: // 개구리 — 머리 위로 솟은 눈
      px(2, 2, 3, 2, fur); px(7, 2, 3, 2, fur);
      break;
    case 12: // 코알라 — 옆으로 큰 귀
      px(0, 3, 3, 4, dark); px(9, 3, 3, 4, dark);
      if (!back) { px(1, 4, 1, 2, WHITE); px(10, 4, 1, 2, WHITE); }
      break;
    default:
  }

  // 머리
  px(2, 3, 8, 7, fur);
  px(1, 4, 10, 5, fur);
  px(2, 9, 8, 1, dark);
  if (kind === 5 || kind === 6) px(5, 3, 2, back ? 5 : 2, dark);  // 햄스터·다람쥐 머리 줄무늬
  if (kind === 9) { px(2, 3, 8, 1, dark); px(1, 4, 1, 5, dark); px(10, 4, 1, 5, dark); if (back) px(2, 4, 8, 5, dark); } // 펭귄 머리 덮개
  if (back) return;

  // 얼굴 — 옆모습은 보는 쪽으로 모은다(왼쪽: 눈 2·6, 오른쪽: 눈 5·9)
  const eyeL = fx > 0 ? 5 : 3 + fx;
  const eyeR = fx < 0 ? 6 : 8 + fx;
  const mid = 5 + fx * 2;
  if (kind === 9) px(fx > 0 ? 4 : 2, 5, fx ? 6 : 8, 4, WHITE);                                 // 펭귄 흰 얼굴
  if (kind === 7) px(fx > 0 ? 5 : fx < 0 ? 1 : 3, 7, 6, 2, WHITE);                            // 여우 흰 주둥이
  if (kind === 5) { px(eyeL - 1, 7, 2, 2, WHITE); px(eyeR, 7, 2, 2, WHITE); }                 // 햄스터 흰 볼
  if (panda) { px(eyeL - 1, 5, 2, 2, INK); px(eyeR, 5, 2, 2, INK); px(eyeL - 1, 7, 1, 1, INK); px(eyeR + 1, 7, 1, 1, INK); }   // 판다 눈 무늬
  else if (kind === 11) { px(fx > 0 ? 4 : 3, 3, 1, 1, INK); px(fx < 0 ? 7 : 8, 3, 1, 1, INK); } // 개구리 눈은 머리 위
  else { px(eyeL, 6, 1, 1, INK); px(eyeR, 6, 1, 1, INK); }
  if (!fx && kind !== 5 && !panda) { px(2, 7, 1, 1, BLUSH); px(9, 7, 1, 1, BLUSH); }

  if (bird) px(mid, 7, 2, 1, BEAK);
  else if (kind === 11) px(fx > 0 ? 4 : fx < 0 ? 2 : 3, 7, 6, 1, shade(fur, -0.3));          // 개구리 넓은 입
  else if (kind === 12) px(mid, 7, 2, 2, INK);                                                 // 코알라 큰 코
  else if (panda) px(mid, 8, 2, 1, INK);
  else if (kind === 4 || kind === 2 || kind === 7) px(mid, 7, 2, 1, INK);                      // 까만 코
  else px(mid, 7, 2, 1, shade(BLUSH, -0.12));                                                  // 분홍 코
}

/** 도우미 해피 — 둥근 몸에 새싹 하나 (12×14 도트) */
export function drawHappy(ctx: CanvasRenderingContext2D, ox = 0, oy = 0, s = 2, blink = false) {
  const px = pen(ctx, ox, oy, s);
  const body = '#F3E6C4';
  const line = '#2B2B2B';
  px(3, 13, 6, 1, 'rgba(0,0,0,0.25)');
  px(5, 0, 1, 2, '#5BA36B');
  px(6, 0, 2, 1, '#7CC48A');
  px(3, 2, 6, 1, line);
  px(2, 3, 1, 1, line); px(9, 3, 1, 1, line);
  px(1, 4, 1, 6, line); px(10, 4, 1, 6, line);
  px(2, 10, 1, 1, line); px(9, 10, 1, 1, line);
  px(3, 11, 6, 1, line);
  px(3, 3, 6, 8, body);
  px(2, 4, 8, 6, body);
  if (blink) { px(4, 6, 1, 1, line); px(7, 6, 1, 1, line); }
  else { px(4, 5, 1, 2, line); px(7, 5, 1, 2, line); }
  px(3, 7, 1, 1, '#F2A9A0'); px(8, 7, 1, 1, '#F2A9A0');
  px(5, 8, 2, 1, line);
  px(4, 12, 1, 1, line); px(7, 12, 1, 1, line);
}

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
}

/** 액자 안쪽 칸(사진 자리) — 벽 칸 안에서의 위치 */
export function frameInner(face: GalleryFace) {
  const size = 20;
  // 보는 쪽으로 조금 붙인다
  const off = { up: [6, 4], down: [6, 8], left: [4, 6], right: [8, 6] }[face];
  return { x: off[0], y: off[1], size };
}

/** 이동식 가벽 — 흰 갤러리 벽(기본 벽보다 밝게), 위에 레일 조명 점 */
export const PARTITION_COLORS = { top: '#F7F5F0', face: '#E2DED5', side: '#CFCABF', edge: '#9C978C', light: '#FFE9A8' };
/** 꾸미기에서 고른 가벽 테두리 */
export const SELECT_COLOR = '#FFD34D';
/** 전시장 바깥(벽 뒤) — 관람 화면 바탕과 같은 색 */
const VOID_COLOR = '#0A0A0A';

/**
 * 방 전체(바닥·기본 벽·출입문·가벽·액자 틀·시작 매트·관람 자리 표시) — 사진은 따로 얹는다.
 * selected: 꾸미기에서 고른 가벽 번호(노란 테두리).
 */
export function drawRoom(ctx: CanvasRenderingContext2D, layout: GalleryLayout, t = TILE, opts: { selected?: number | null } = {}) {
  const theme = THEME_META[layout.theme ?? 'wood'];
  const walls = wallSet(layout);
  // 바닥과 맞닿지 않은 벽 칸은 전시장 바깥(창고·건물 밖) — 어둡게 비워 둔다
  const shown = new Set(visibleWalls(layout).map(p => key(p.x, p.y)));
  const solid = solidSet(layout);
  const unit = t / 16;
  for (let y = 0; y < layout.grid.h; y += 1) {
    for (let x = 0; x < layout.grid.w; x += 1) {
      const X = x * t;
      const Y = y * t;
      if (walls.has(key(x, y)) && !shown.has(key(x, y))) {
        ctx.fillStyle = VOID_COLOR;
        ctx.fillRect(X, Y, t, t);
        continue;
      }
      if (walls.has(key(x, y))) {
        ctx.fillStyle = theme.wall;
        ctx.fillRect(X, Y, t, t);
        ctx.fillStyle = theme.wallTop;
        ctx.fillRect(X, Y, t, t * 0.3);
        ctx.fillStyle = theme.edge;
        ctx.fillRect(X, Y + t - unit, t, unit);
        // 벽돌 줄
        ctx.fillStyle = shade(theme.wall, -0.05);
        ctx.fillRect(X, Y + t * 0.62, t, unit);
        ctx.fillRect(X + ((x % 2) ? t * 0.25 : t * 0.7), Y + t * 0.3, unit, t * 0.32);
        continue;
      }
      ctx.fillStyle = theme.floor[(x + y) % 2];
      ctx.fillRect(X, Y, t, t);
      const h = hash(x, y);
      ctx.fillStyle = theme.speck;
      ctx.fillRect(X + (h % 12 + 2) * unit, Y + ((h >> 4) % 12 + 2) * unit, unit, unit);
      if (h % 3 === 0) ctx.fillRect(X + ((h >> 8) % 12 + 2) * unit, Y + ((h >> 12) % 12 + 2) * unit, unit, unit);
      // 위가 벽·가벽이면 그림자
      if (solid.has(key(x, y - 1)) && !solid.has(key(x, y))) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(X, Y, t, unit * 3);
      }
    }
  }

  // 출입문(기본 벽 칸에 유리문 그림만 — 막힌 칸 그대로). 손잡이는 문이 이어지는 쪽 반대편에 둔다
  const door = layout.room ? HALLS[layout.room]?.door ?? [] : [];
  const doorKeys = new Set(door.map(d => key(d.x, d.y)));
  door.forEach(d => {
    const X = d.x * t;
    const Y = d.y * t;
    ctx.fillStyle = theme.edge;
    ctx.fillRect(X, Y, t, t);
    ctx.fillStyle = '#A9C3CC';
    ctx.fillRect(X + unit * 1.5, Y + unit * 2, t - unit * 3, t - unit * 4);
    ctx.fillStyle = '#D6E6EA';
    ctx.fillRect(X + unit * 3, Y + unit * 3, unit * 2, t - unit * 7);
    ctx.fillStyle = '#5C6B70';
    if (doorKeys.has(key(d.x + 1, d.y))) ctx.fillRect(X + t - unit * 2.5, Y + t * 0.45, unit, unit * 3);
    else if (doorKeys.has(key(d.x - 1, d.y))) ctx.fillRect(X + unit * 1.5, Y + t * 0.45, unit, unit * 3);
    else if (doorKeys.has(key(d.x, d.y + 1))) ctx.fillRect(X + t * 0.45, Y + t - unit * 3, unit * 3, unit);
    else ctx.fillRect(X + t * 0.45, Y + unit * 2, unit * 3, unit);
  });

  // 가벽 — 그림자 먼저(다른 가벽 위에 그림자가 얹히지 않게), 위쪽 가벽부터 그린다
  const parts = partitionsOf(layout).map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x);
  for (const { p } of parts) {
    const w = p.dir === 'h' ? 2 : 1;
    const h = p.dir === 'h' ? 1 : 2;
    const bx = p.x;
    const byy = p.y + h;
    for (let k = 0; k < w; k += 1) {
      if (!solid.has(key(bx + k, byy))) {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect((bx + k) * t, byy * t, t, unit * 3);
      }
    }
  }
  for (const { p, i } of parts) {
    const X = p.x * t;
    const Y = p.y * t;
    const W = (p.dir === 'h' ? 2 : 1) * t;
    const H = (p.dir === 'h' ? 1 : 2) * t;
    const faceH = t * 0.55;
    ctx.fillStyle = PARTITION_COLORS.top;
    ctx.fillRect(X, Y, W, H);
    ctx.fillStyle = PARTITION_COLORS.face;
    ctx.fillRect(X, Y + H - faceH, W, faceH);
    ctx.fillStyle = PARTITION_COLORS.side;
    ctx.fillRect(X, Y, unit, H);
    ctx.fillRect(X + W - unit, Y, unit, H);
    ctx.fillRect(X, Y + H - faceH, W, unit);
    ctx.fillStyle = PARTITION_COLORS.edge;
    ctx.fillRect(X, Y + H - unit, W, unit);
    // 레일 조명 점
    ctx.fillStyle = PARTITION_COLORS.light;
    if (p.dir === 'h') {
      ctx.fillRect(X + t * 0.5 - unit, Y + unit * 2, unit * 2, unit);
      ctx.fillRect(X + t * 1.5 - unit, Y + unit * 2, unit * 2, unit);
    } else {
      ctx.fillRect(X + t * 0.5 - unit, Y + unit * 3, unit * 2, unit);
      ctx.fillRect(X + t * 0.5 - unit, Y + t * 0.9, unit * 2, unit);
    }
    if (opts.selected === i) {
      ctx.strokeStyle = SELECT_COLOR;
      ctx.lineWidth = unit * 2;
      ctx.strokeRect(X + unit, Y + unit, W - unit * 2, H - unit * 2);
    }
  }

  // 시작 매트
  const s = layout.spawn;
  ctx.fillStyle = '#6E2F2A';
  ctx.fillRect(s.x * t + unit * 2, s.y * t + unit * 4, t - unit * 4, t - unit * 8);
  ctx.fillStyle = '#8C4038';
  ctx.fillRect(s.x * t + unit * 3, s.y * t + unit * 5, t - unit * 6, t - unit * 10);

  // 액자 틀 + 관람 자리 표시(작은 조명 웅덩이)
  for (const f of layout.frames) {
    const inner = frameInner(f.face);
    const k = t / TILE;
    const fx = f.x * t + inner.x * k;
    const fy = f.y * t + inner.y * k;
    const fs = inner.size * k;
    const st = standOf(f);
    const sx = st.x * t;
    const sy = st.y * t;
    ctx.fillStyle = 'rgba(255,232,170,0.10)';
    ctx.fillRect(sx + unit * 2, sy + unit * 2, t - unit * 4, t - unit * 4);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(fx - 2 * k + unit, fy - 2 * k + unit, fs + 4 * k, fs + 4 * k);
    ctx.fillStyle = FRAME_GOLD;
    ctx.fillRect(fx - 2 * k, fy - 2 * k, fs + 4 * k, fs + 4 * k);
    ctx.fillStyle = '#1A1A1A';
    ctx.fillRect(fx, fy, fs, fs);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (const [cx, cy] of [[2, 2], [13, 2], [2, 13], [13, 13]]) ctx.fillRect(sx + cx * unit, sy + cy * unit, unit, unit);
  }
}

/** 사진을 작은 도트로 — n×n 칸으로 줄여 그린다(가운데를 잘라 정사각형) */
export function pixelatePhoto(img: CanvasImageSource & { width: number; height: number }, n = 11): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const w = img.width;
  const h = img.height;
  const side = Math.min(w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, n, n);
  return c;
}
