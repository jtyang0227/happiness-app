/** 보는 곳 — 시·도 대표 지점(위도, 경도). 해피니스 웹의 빛 예보와 같은 값 */
export interface Place { key: string; lat: number; lng: number }

export const PLACES: readonly Place[] = [
  { key: '서울', lat: 37.57, lng: 126.98 }, { key: '인천', lat: 37.46, lng: 126.71 },
  { key: '강원', lat: 37.8, lng: 128.6 }, { key: '대전', lat: 36.35, lng: 127.38 },
  { key: '대구', lat: 35.87, lng: 128.6 }, { key: '광주', lat: 35.16, lng: 126.85 },
  { key: '부산', lat: 35.18, lng: 129.08 }, { key: '제주', lat: 33.5, lng: 126.53 },
];

export const SEOUL: Place = { key: '서울', lat: 37.57, lng: 126.98 };
