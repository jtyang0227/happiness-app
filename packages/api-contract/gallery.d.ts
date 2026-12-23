import type { LocalDateTime } from './envelope';
import type { PhotoResponse, PhotoSale } from './photo';

/** 픽셀 전시장 바닥 색 */
export type GalleryTheme = 'wood' | 'stone' | 'mint' | 'night';
/** 액자가 보는 쪽 — 그 쪽 한 칸이 관람 자리 */
export type GalleryFace = 'up' | 'down' | 'left' | 'right';

export interface GalleryPoint { x: number; y: number }

export interface GalleryFrame extends GalleryPoint {
  face: GalleryFace;
  /** 걸린 사진 id. 0 = 기본 그림(사진을 걸기 전 자리 — 새 전시장에 미리 걸려 있다) */
  photoId: number;
}

/** 노들갤러리 전시장(평면도 모양, 한 칸 1.25m) — hall1 1관(30×35m, 26×30칸, 가벽 14), hall2 2관(30×20m ㄱ자, 26×18칸, 가벽 8) */
export type GalleryRoom = 'hall1' | 'hall2';

/** 이동식 가벽 — 두 칸. h는 (x,y)·(x+1,y), v는 (x,y)·(x,y+1) */
export interface GalleryPartition extends GalleryPoint {
  dir: 'h' | 'v';
}

/**
 * 배치(version 2). grid·walls(전시장 기본 벽)는 서버가 room에서 채운다 — 보낸 값은 버린다.
 * 가벽은 전시장별 개수까지, 기본 벽·다른 가벽·시작 자리와 겹치지 않게. 액자 40(기본 벽·가벽 칸에만), 사진은 내 사진만.
 * room·partitions가 없는 배치는 예전(version 1) 자유 방 — 꾸미기는 새 전시장 1로 다시 시작한다.
 */
export interface GalleryLayout {
  version?: 1 | 2;
  room?: GalleryRoom;
  grid: { w: number; h: number };
  theme?: GalleryTheme;
  walls: GalleryPoint[];
  partitions?: GalleryPartition[];
  frames: GalleryFrame[];
  spawn: GalleryPoint;
}

/**
 * 캐릭터 조각 번호 — kind 0 사람 / 1~12 작은 동물(토끼·곰·고양이·강아지·햄스터·다람쥐·여우·판다·펭귄·병아리·개구리·코알라).
 * 사람: hair 0~5, hairColor 0~7, skin 0~4, outfit 0~4, outfitColor 0~7. 동물: fur 0~7(털 색), outfitColor(목도리 색).
 * 서버는 빠진 칸을 0으로 채운다. 12-21 이전에 저장한 값에는 kind·fur가 없을 수 있다(사람으로 읽는다).
 */
export interface GalleryAvatar {
  kind: number;
  fur: number;
  hair: number;
  hairColor: number;
  skin: number;
  outfit: number;
  outfitColor: number;
}

/** GET/PUT /gallery/mine — 래퍼 없음. photos는 액자에 걸린 내 사진(액자 순서), sale은 판매 정보를 적은 사진에만 */
export interface MyGallery {
  layout: GalleryLayout | null;
  avatar: GalleryAvatar | null;
  published: boolean;
  updatedAt: LocalDateTime | null;
  photos: (PhotoResponse & { sale?: PhotoSale })[];
}

/** PUT /gallery/mine — 보낸 칸만 바뀐다(null = 지우기). 공개는 내 사진이 걸린 액자(photoId > 0)가 1개 이상일 때만 */
export interface MyGalleryRequest {
  layout?: GalleryLayout | null;
  avatar?: GalleryAvatar | null;
  published?: boolean;
}

/** GET /portfolio/{profileName}/gallery — 공개 포트폴리오 + 공개한 전시장만(아니면 404). 연락처 없음(인스타그램은 공개 포트폴리오에 이미 보이는 값) */
export interface PublicGallery {
  owner: { name: string; profileName: string | null; avatarUrl: string | null; instagramId: string | null };
  avatar: GalleryAvatar | null;
  layout: GalleryLayout;
  /** sale은 작가가 가격·크기를 적었거나 판매된 사진에만 있다 */
  photos: (PhotoResponse & { sale?: PhotoSale })[];
  updatedAt: LocalDateTime;
}
