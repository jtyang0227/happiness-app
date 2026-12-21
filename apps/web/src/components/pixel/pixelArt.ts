/**
 * 픽셀 전시장 그림 — 외부 에셋 없이 canvas 2D로 도트를 찍는다(Phaser 텍스처·꾸미기 미리보기 공용).
 * 캐릭터·해피는 우리가 직접 그린 모양이다(기존 게임 캐릭터를 따라 하지 않는다).
 */
import type { GalleryAvatar, GalleryFace, GalleryLayout, GalleryPoint, GalleryTheme } from '@happiness/api-contract';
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

type FloorPattern = 'plank' | 'slab' | 'tile';
/** 바닥 두 톤·결 무늬, 벽 윗면(wallTop)·앞면(face)·걸레받이(wall)·가장 어두운 선(edge) */
export const THEME_META: Record<GalleryTheme, { label: string; floor: [string, string]; speck: string; wallTop: string; wall: string; face: string; edge: string; pattern: FloorPattern }> = {
  wood: { label: '나무', floor: ['#A6744A', '#996941'], speck: '#7E5434', wallTop: '#4D4741', wall: '#37322D', face: '#CFC7B8', edge: '#231F1B', pattern: 'plank' },
  stone: { label: '돌', floor: ['#8E8F94', '#85868B'], speck: '#6F7075', wallTop: '#4C4D53', wall: '#36373C', face: '#C9CACF', edge: '#222327', pattern: 'slab' },
  mint: { label: '민트', floor: ['#9CC9B5', '#90BEAA'], speck: '#7FAE99', wallTop: '#465E55', wall: '#33453F', face: '#E1ECE6', edge: '#1F2B27', pattern: 'tile' },
  night: { label: '밤', floor: ['#30364A', '#2A2F40'], speck: '#1F2331', wallTop: '#3C3F4C', wall: '#1E202A', face: '#8E92A6', edge: '#111219', pattern: 'plank' },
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
  px(3, 15, 6, 1, 'rgba(18,12,38,0.25)');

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

  px(3, 15, 6, 1, 'rgba(18,12,38,0.25)');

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
  px(3, 13, 6, 1, 'rgba(18,12,38,0.25)');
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
export const PARTITION_COLORS = { top: '#F7F5F0', face: '#ECE8DF', side: '#D6D1C6', edge: '#9C978C', light: '#FFE9A8' };
/** 꾸미기에서 고른 가벽 테두리 */
export const SELECT_COLOR = '#FFD34D';
/** 전시장 바깥(벽 뒤) — 관람 화면 바탕과 같은 색 */
const VOID_COLOR = '#0A0A0A';
/** 벽·가벽 윗면 두께(도트) — 그 아래가 앞면 */
const CAP = 3;
const FRAME_LIGHT = '#F6ECCB';
const FRAME_DARK = '#B39A62';

type Theme = (typeof THEME_META)[GalleryTheme];

/** 바닥 한 칸 — 나무는 엇갈린 널빤지, 돌은 판석, 민트는 작은 타일. 한 도트 = t/16 */
function drawFloor(ctx: CanvasRenderingContext2D, theme: Theme, x: number, y: number, X: number, Y: number, t: number) {
  const u = t / 16;
  const [a, b] = theme.floor;
  if (theme.pattern === 'plank') {
    for (let r = 0; r < 4; r += 1) {
      const gy = y * 4 + r;
      const u0 = x * 16 + (hash(gy, 91) % 4) * 8; // 이음선이 줄마다 엇갈린다
      let cur = 0;
      while (cur < 16) {
        const plank = Math.floor((u0 + cur) / 32);
        const end = Math.min(16, (plank + 1) * 32 - u0);
        const tone = hash(plank, gy) % 4;
        ctx.fillStyle = tone === 0 ? b : tone === 1 ? shade(a, 0.03) : a;
        ctx.fillRect(X + cur * u, Y + r * 4 * u, (end - cur) * u, 4 * u);
        if ((u0 + cur) % 32 === 0) {
          ctx.fillStyle = 'rgba(18,12,38,0.16)';
          ctx.fillRect(X + cur * u, Y + r * 4 * u, u, 3 * u);
        }
        const knot = plank * 32 + 5 + (hash(plank, gy * 3 + 1) % 22) - u0;
        if (hash(plank + 5, gy) % 4 === 0 && knot >= cur && knot + 2 <= end) {
          ctx.fillStyle = 'rgba(18,12,38,0.13)';
          ctx.fillRect(X + knot * u, Y + (r * 4 + 1) * u, 2 * u, u);
        }
        cur = end;
      }
      ctx.fillStyle = 'rgba(18,12,38,0.10)';
      ctx.fillRect(X, Y + (r * 4 + 3) * u, t, u);
    }
    return;
  }
  if (theme.pattern === 'tile') {
    for (let q = 0; q < 4; q += 1) {
      const sx = q % 2;
      const sy = q >> 1;
      ctx.fillStyle = (x * 2 + sx + y * 2 + sy) % 2 ? b : a;
      ctx.fillRect(X + sx * 8 * u, Y + sy * 8 * u, 8 * u, 8 * u);
      ctx.fillStyle = 'rgba(255,244,214,0.20)';
      ctx.fillRect(X + sx * 8 * u, Y + sy * 8 * u, 8 * u, u);
      ctx.fillRect(X + sx * 8 * u, Y + sy * 8 * u, u, 8 * u);
    }
    return;
  }
  const h = hash(x, y);
  ctx.fillStyle = h % 3 === 0 ? b : h % 3 === 1 ? shade(a, 0.02) : a;
  ctx.fillRect(X, Y, t, t);
  ctx.fillStyle = 'rgba(255,244,214,0.07)';
  ctx.fillRect(X, Y, t, u);
  ctx.fillRect(X, Y, u, t);
  ctx.fillStyle = 'rgba(18,12,38,0.16)';
  ctx.fillRect(X, Y + t - u, t, u);
  ctx.fillRect(X + t - u, Y, u, t);
  ctx.fillStyle = theme.speck;
  ctx.fillRect(X + ((h >> 4) % 11 + 2) * u, Y + ((h >> 8) % 11 + 2) * u, u, u);
  if (h % 2) ctx.fillRect(X + ((h >> 12) % 11 + 2) * u, Y + ((h >> 16) % 11 + 2) * u, u, u);
}

/**
 * 조명 — 방을 어둡게 덮고 액자 앞(따뜻한 빛)·출입문(찬 빛)만 밝힌다. 빛은 걸어서 닿는 칸으로만 퍼진다(벽 너머로 새지 않음).
 * 4px 칸 단위로 다섯 단계라 도트 그림처럼 계단진다.
 */
function drawLights(ctx: CanvasRenderingContext2D, layout: GalleryLayout, t: number, walls: Set<string>, shown: Set<string>, solid: Set<string>) {
  const { w: W, h: H } = layout.grid;
  const N = 8;
  const perTile: number[][] = Array.from({ length: W * H }, () => []);
  const lights: { x: number; y: number; r: number; power: number; warm: boolean }[] = [];
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !solid.has(key(x, y));
  const add = (light: (typeof lights)[number], starts: GalleryPoint[], also: GalleryPoint[], depth: number) => {
    const id = lights.push(light) - 1;
    const seen = new Set<string>();
    const mark = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= W || y >= H || seen.has(key(x, y))) return false;
      seen.add(key(x, y));
      perTile[y * W + x].push(id);
      return true;
    };
    also.forEach(p => mark(p.x, p.y));
    let ring = starts.filter(p => open(p.x, p.y) && mark(p.x, p.y));
    for (let d = 0; d <= depth && ring.length; d += 1) {
      const next: GalleryPoint[] = [];
      for (const p of ring) {
        // 빛이 닿은 바닥 옆의 벽·가벽도 밝힌다
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (!open(p.x + dx, p.y + dy)) mark(p.x + dx, p.y + dy);
        if (d === depth) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (open(p.x + dx, p.y + dy) && mark(p.x + dx, p.y + dy)) next.push({ x: p.x + dx, y: p.y + dy });
        }
      }
      ring = next;
    }
  };
  for (const f of layout.frames) {
    const st = standOf(f);
    add({ x: st.x + 0.5 + (f.x - st.x) * 0.3, y: st.y + 0.5 + (f.y - st.y) * 0.3, r: 2.7, power: 1, warm: true }, [st], [f], 3);
  }
  const door = layout.room ? HALLS[layout.room]?.door ?? [] : [];
  for (const d of door) {
    const starts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: d.x + dx, y: d.y + dy }));
    add({ x: d.x + 0.5, y: d.y + 0.5, r: 3.4, power: 0.8, warm: false }, starts, [d], 3);
  }
  const DARK = 0.46;
  for (let ty = 0; ty < H; ty += 1) {
    for (let tx = 0; tx < W; tx += 1) {
      const k = key(tx, ty);
      if (walls.has(k) && !shown.has(k)) continue;
      const ids = perTile[ty * W + tx];
      // 벽·가벽은 칸 하나를 한 밝기로(면에 얼룩이 지지 않게), 바닥은 4px 계단으로
      const n = solid.has(k) ? 1 : N;
      const c = t / n;
      for (let j = 0; j < n * n; j += 1) {
        const px = tx + ((j % n) + 0.5) / n;
        const py = ty + (Math.floor(j / n) + 0.5) / n;
        let v = 0;
        let warm = 0;
        let cool = 0;
        for (const id of ids) {
          const l = lights[id];
          const val = l.power * Math.max(0, 1 - Math.hypot(px - l.x, py - l.y) / l.r);
          if (val > v) v = val;
          if (l.warm) warm = Math.max(warm, val); else cool = Math.max(cool, val);
        }
        const q = Math.min(4, Math.floor(v * 5)) / 4;
        const X = tx * t + (j % n) * c;
        const Y = ty * t + Math.floor(j / n) * c;
        if (q < 1) {
          ctx.fillStyle = `rgba(7,8,16,${(DARK * (1 - q)).toFixed(3)})`;
          ctx.fillRect(X, Y, c, c);
        }
        if (q > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = warm >= cool ? `rgba(255,196,110,${(0.1 * q).toFixed(3)})` : `rgba(156,200,224,${(0.1 * q).toFixed(3)})`;
          ctx.fillRect(X, Y, c, c);
          ctx.globalCompositeOperation = 'source-over';
        }
      }
    }
  }
}

/**
 * 방 전체(바닥·기본 벽·출입문·가벽·액자 틀·시작 매트·관람 자리 표시) — 사진은 따로 얹는다.
 * 위에서 비스듬히 본 그림: 아래가 바닥인 벽 칸은 앞면(윗면 CAP칸 + 회벽 + 걸레받이), 나머지는 윗면만.
 * selected: 꾸미기에서 고른 가벽 번호(노란 테두리). lit: 조명(관람·미리 걸어 보기) — 꾸미기는 밝게 둔다.
 */
export function drawRoom(ctx: CanvasRenderingContext2D, layout: GalleryLayout, t = TILE, opts: { selected?: number | null; lit?: boolean } = {}) {
  const theme = THEME_META[layout.theme ?? 'wood'];
  const walls = wallSet(layout);
  // 바닥과 맞닿지 않은 벽 칸은 전시장 바깥(창고·건물 밖) — 어둡게 비워 둔다
  const shown = new Set(visibleWalls(layout).map(p => key(p.x, p.y)));
  const solid = solidSet(layout);
  const unit = t / 16;
  const { w: GW, h: GH } = layout.grid;
  const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < GW && y < GH && !walls.has(key(x, y));
  const capLight = shade(theme.wallTop, 0.09);
  for (let y = 0; y < GH; y += 1) {
    for (let x = 0; x < GW; x += 1) {
      const X = x * t;
      const Y = y * t;
      if (walls.has(key(x, y)) && !shown.has(key(x, y))) {
        ctx.fillStyle = VOID_COLOR;
        ctx.fillRect(X, Y, t, t);
        continue;
      }
      if (walls.has(key(x, y))) {
        const front = isFloor(x, y + 1);
        const capH = (front ? CAP : 16) * unit;
        ctx.fillStyle = theme.wallTop;
        ctx.fillRect(X, Y, t, t);
        if (front) {
          // 앞면 — 윗면 바로 아래 그늘, 회벽, 아래쪽 옅은 그늘, 걸레받이
          ctx.fillStyle = theme.face;
          ctx.fillRect(X, Y + capH, t, t - capH);
          ctx.fillStyle = shade(theme.face, -0.16);
          ctx.fillRect(X, Y + capH, t, unit);
          ctx.fillStyle = shade(theme.face, -0.05);
          ctx.fillRect(X, Y + 13 * unit, t, 2 * unit);
          ctx.fillStyle = theme.wall;
          ctx.fillRect(X, Y + 15 * unit, t, unit);
          // 옆이 벽 윗면이면 안쪽 모서리 그늘, 옆이 바닥이면 벽이 끝나는 선
          ctx.fillStyle = shade(theme.face, -0.12);
          if (shown.has(key(x - 1, y)) && !isFloor(x - 1, y + 1)) ctx.fillRect(X, Y + capH, unit, t - capH - unit);
          if (shown.has(key(x + 1, y)) && !isFloor(x + 1, y + 1)) ctx.fillRect(X + t - unit, Y + capH, unit, t - capH - unit);
        }
        // 윗면 가장자리 — 빛은 왼쪽 위에서: 위·왼쪽은 밝은 선, 오른쪽·아래는 어두운 선
        if (!shown.has(key(x, y - 1))) { ctx.fillStyle = capLight; ctx.fillRect(X, Y, t, unit); }
        if (!shown.has(key(x - 1, y))) { ctx.fillStyle = capLight; ctx.fillRect(X, Y, unit, capH); }
        if (!shown.has(key(x + 1, y))) { ctx.fillStyle = theme.edge; ctx.fillRect(X + t - unit, Y, unit, capH); }
        if (!front && !shown.has(key(x, y + 1))) { ctx.fillStyle = theme.edge; ctx.fillRect(X, Y + t - unit, t, unit); }
        continue;
      }
      drawFloor(ctx, theme, x, y, X, Y, t);
      // 위가 벽·가벽이면 두 단 그림자, 왼쪽이 벽·가벽이면 옅은 그림자
      if (solid.has(key(x, y))) continue;
      if (solid.has(key(x, y - 1))) {
        ctx.fillStyle = 'rgba(18,12,38,0.30)';
        ctx.fillRect(X, Y, t, unit * 2);
        ctx.fillStyle = 'rgba(18,12,38,0.14)';
        ctx.fillRect(X, Y + unit * 2, t, unit * 2);
      }
      if (solid.has(key(x - 1, y))) {
        ctx.fillStyle = 'rgba(18,12,38,0.12)';
        ctx.fillRect(X, Y, unit * 2, t);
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
    ctx.fillStyle = '#C2D7DE';
    ctx.fillRect(X + unit * 6, Y + unit * 3, unit, t - unit * 9);
    ctx.fillStyle = '#5C6B70';
    if (doorKeys.has(key(d.x + 1, d.y))) ctx.fillRect(X + t - unit * 2.5, Y + t * 0.45, unit, unit * 3);
    else if (doorKeys.has(key(d.x - 1, d.y))) ctx.fillRect(X + unit * 1.5, Y + t * 0.45, unit, unit * 3);
    else if (doorKeys.has(key(d.x, d.y + 1))) ctx.fillRect(X + t * 0.45, Y + t - unit * 3, unit * 3, unit);
    else ctx.fillRect(X + t * 0.45, Y + unit * 2, unit * 3, unit);
  });

  // 가벽 — 위쪽 가벽부터 그린다(아래 가벽이 위 가벽의 앞면을 가린다). 얇은 윗면 + 흰 앞면 + 다리
  const parts = partitionsOf(layout).map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x);
  for (const { p, i } of parts) {
    const X = p.x * t;
    const Y = p.y * t;
    const W = (p.dir === 'h' ? 2 : 1) * t;
    const H = (p.dir === 'h' ? 1 : 2) * t;
    const faceH = (16 - CAP) * unit;
    const fy = Y + H - faceH;
    ctx.fillStyle = PARTITION_COLORS.top;
    ctx.fillRect(X, Y, W, H);
    ctx.fillStyle = PARTITION_COLORS.face;
    ctx.fillRect(X, fy, W, faceH);
    ctx.fillStyle = PARTITION_COLORS.side;
    ctx.fillRect(X, fy, W, unit);
    ctx.fillRect(X + W - unit, Y, unit, H);
    ctx.fillRect(X, fy + faceH - unit * 3, W, unit * 2);
    ctx.fillStyle = PARTITION_COLORS.edge;
    ctx.fillRect(X, Y + H - unit, W, unit);
    // 다리
    ctx.fillStyle = theme.edge;
    ctx.fillRect(X + unit, Y + H - unit, unit * 2, unit);
    ctx.fillRect(X + W - unit * 3, Y + H - unit, unit * 2, unit);
    // 레일 조명 점
    ctx.fillStyle = PARTITION_COLORS.light;
    if (p.dir === 'h') {
      ctx.fillRect(X + t * 0.5 - unit, Y + unit, unit * 2, unit);
      ctx.fillRect(X + t * 1.5 - unit, Y + unit, unit * 2, unit);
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

  // 시작 매트 — 테두리 한 줄 두른 깔개
  const s = layout.spawn;
  ctx.fillStyle = '#5A2622';
  ctx.fillRect(s.x * t + unit * 2, s.y * t + unit * 4, t - unit * 4, t - unit * 8);
  ctx.fillStyle = '#8C4038';
  ctx.fillRect(s.x * t + unit * 3, s.y * t + unit * 5, t - unit * 6, t - unit * 10);
  ctx.fillStyle = '#B7655A';
  ctx.fillRect(s.x * t + unit * 4, s.y * t + unit * 6, t - unit * 8, unit);
  ctx.fillRect(s.x * t + unit * 4, s.y * t + unit * 9, t - unit * 8, unit);

  if (opts.lit) drawLights(ctx, layout, t, walls, shown, solid);

  // 액자 틀(조명 위에 — 틀은 늘 또렷하게). 꾸미기에서는 관람 자리도 표시한다
  for (const f of layout.frames) {
    const inner = frameInner(f.face);
    const k = t / TILE;
    const fx = f.x * t + inner.x * k;
    const fy = f.y * t + inner.y * k;
    const fs = inner.size * k;
    const o = 2 * k;
    if (!opts.lit) {
      const st = standOf(f);
      const sx = st.x * t;
      const sy = st.y * t;
      ctx.fillStyle = 'rgba(255,232,170,0.10)';
      ctx.fillRect(sx + unit * 2, sy + unit * 2, t - unit * 4, t - unit * 4);
      ctx.fillStyle = 'rgba(255,244,214,0.30)';
      for (const [cx, cy] of [[2, 2], [13, 2], [2, 13], [13, 13]]) ctx.fillRect(sx + cx * unit, sy + cy * unit, unit, unit);
    }
    // 아래를 보는 액자(벽 앞면에 걸린 것) 위에는 작은 그림 조명
    if (f.face === 'down') {
      ctx.fillStyle = theme.edge;
      ctx.fillRect(f.x * t + 7 * unit, f.y * t, 2 * unit, unit);
      ctx.fillStyle = PARTITION_COLORS.light;
      ctx.fillRect(f.x * t + 5 * unit, f.y * t + unit, 6 * unit, unit);
    }
    ctx.fillStyle = 'rgba(18,12,38,0.38)';
    ctx.fillRect(fx - o + unit, fy - o + unit, fs + o * 2, fs + o * 2);
    ctx.fillStyle = FRAME_DARK;
    ctx.fillRect(fx - o, fy - o, fs + o * 2, fs + o * 2);
    ctx.fillStyle = FRAME_LIGHT;
    ctx.fillRect(fx - o, fy - o, fs + o * 2 - k, fs + o * 2 - k);
    ctx.fillStyle = FRAME_GOLD;
    ctx.fillRect(fx - o + k, fy - o + k, fs + o * 2 - 2 * k, fs + o * 2 - 2 * k);
    ctx.fillStyle = '#1A1A1A';
    ctx.fillRect(fx, fy, fs, fs);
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

/**
 * 기본 그림 — 사진을 걸기 전 액자에 보이는 우리가 그린 작은 도트 그림(12×12, [색, x, y, 가로, 세로]).
 * 가짓수는 galleryLogic.ts ART_COUNT와 같게. 어느 그림인지는 액자 자리로 정한다(artOf).
 */
type ArtRect = [string, number, number, number, number];
const DEFAULT_ARTS: { name: string; rects: ArtRect[] }[] = [
  { name: '노을 바다', rects: [
    ['#F7C873', 0, 0, 12, 3], ['#F29B5C', 0, 3, 12, 3], ['#E2705A', 0, 6, 12, 2],
    ['#FFF1C2', 4, 3, 4, 5], ['#FFF1C2', 3, 4, 6, 3],
    ['#35568F', 0, 8, 12, 4], ['#FFD98A', 5, 8, 2, 1], ['#FFD98A', 4, 9, 4, 1], ['#FFD98A', 5, 10, 2, 1], ['#27406E', 0, 11, 12, 1],
  ] },
  { name: '달 뜬 산', rects: [
    ['#1E2A4A', 0, 0, 12, 12], ['#FFF6D6', 8, 1, 3, 3], ['#1E2A4A', 8, 1, 1, 1], ['#C9D4F0', 2, 2, 1, 1], ['#C9D4F0', 5, 1, 1, 1], ['#C9D4F0', 3, 5, 1, 1],
    ['#56688F', 4, 5, 2, 1], ['#56688F', 3, 6, 4, 1], ['#56688F', 2, 7, 6, 1], ['#56688F', 1, 8, 8, 1],
    ['#E7ECF7', 4, 5, 2, 1], ['#3D4C70', 8, 7, 2, 1], ['#3D4C70', 7, 8, 4, 1], ['#3D4C70', 0, 9, 12, 1], ['#2A3552', 0, 10, 12, 2],
  ] },
  { name: '돛단배', rects: [
    ['#BFE0F5', 0, 0, 12, 8], ['#FFFFFF', 1, 1, 3, 1], ['#FFFFFF', 2, 2, 3, 1], ['#FFFFFF', 8, 3, 3, 1],
    ['#3F7FB8', 0, 8, 12, 4], ['#6FA8D6', 1, 9, 2, 1], ['#6FA8D6', 8, 10, 3, 1],
    ['#7A4B2E', 4, 7, 5, 1], ['#7A4B2E', 5, 8, 3, 1], ['#4A2E1C', 6, 2, 1, 5],
    ['#FAFAF7', 7, 3, 1, 1], ['#FAFAF7', 7, 4, 2, 1], ['#FAFAF7', 7, 5, 3, 1], ['#E2574C', 4, 4, 2, 1], ['#E2574C', 3, 5, 3, 1],
  ] },
  { name: '언덕 위 나무', rects: [
    ['#E8F1DA', 0, 0, 12, 12], ['#F6D66B', 9, 1, 2, 2],
    ['#4E8C5B', 3, 2, 5, 1], ['#4E8C5B', 2, 3, 7, 3], ['#4E8C5B', 3, 6, 5, 1], ['#6FAE78', 3, 3, 2, 1], ['#6FAE78', 5, 2, 2, 1], ['#3A6E47', 6, 5, 2, 1],
    ['#7A4B2E', 5, 7, 1, 3], ['#8FBF6E', 0, 9, 12, 1], ['#7BAA5C', 0, 10, 12, 2], ['#8FBF6E', 2, 10, 3, 1], ['#8FBF6E', 8, 11, 2, 1],
  ] },
  { name: '꽃 한 송이', rects: [
    ['#FBE9EC', 0, 0, 12, 12],
    ['#E58FA6', 5, 1, 2, 2], ['#E58FA6', 3, 3, 2, 2], ['#E58FA6', 7, 3, 2, 2], ['#E58FA6', 5, 5, 2, 2], ['#F2B5C4', 4, 2, 1, 1], ['#F2B5C4', 7, 2, 1, 1],
    ['#F6D66B', 5, 3, 2, 2], ['#4E8C5B', 5, 7, 1, 4], ['#4E8C5B', 6, 8, 2, 1], ['#4E8C5B', 3, 9, 2, 1], ['#C98A5E', 3, 11, 6, 1],
  ] },
  { name: '색 조각', rects: [
    ['#F4EBDA', 0, 0, 12, 12], ['#D9483B', 1, 1, 5, 5], ['#2F5FA8', 7, 6, 4, 5], ['#F2C14E', 7, 1, 4, 2], ['#F2C14E', 1, 8, 3, 3],
    ['#1E1E1E', 6, 0, 1, 12], ['#1E1E1E', 0, 6, 12, 1], ['#1E1E1E', 7, 3, 5, 1], ['#1E1E1E', 4, 7, 1, 5],
  ] },
];
export const DEFAULT_ART_NAMES = DEFAULT_ARTS.map(a => a.name);

/** 기본 그림 한 장 — 12×12 도트 캔버스(크게 그릴 때는 도트 그대로 늘린다) */
export function defaultArt(index: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 12;
  c.height = 12;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const art = DEFAULT_ARTS[((index % DEFAULT_ARTS.length) + DEFAULT_ARTS.length) % DEFAULT_ARTS.length];
  for (const [color, x, y, w, h] of art.rects) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  return c;
}
