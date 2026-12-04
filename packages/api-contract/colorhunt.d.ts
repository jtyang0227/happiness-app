// 색 사냥(출사 팔레트) — PLANNING_outing-flow-after-login.md 시안 H

/** 모임장이 고른 색 하나 */
export interface HuntColor {
  /** #RRGGBB(대문자) */
  hex: string;
  /** 12자까지 */
  name: string;
}

/** 색 맞추기에 쓰는 출사 사진(최근 40장) */
export interface HuntPhoto {
  id: number;
  imageUrl: string;
  memberId: number;
  memberName: string;
}

/** GET /gatherings/{id}/color-hunt — 래퍼 없음. 색이 없거나 출사 전이면 photos = [] */
export interface ColorHunt {
  colors: HuntColor[];
  status: string;
  photos: HuntPhoto[];
}

/** PUT /gatherings/{id}/color-hunt — 3~5개, [] = 지우기 */
export interface ColorHuntRequest {
  colors: HuntColor[];
}
