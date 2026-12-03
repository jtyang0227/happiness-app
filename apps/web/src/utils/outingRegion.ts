/**
 * 출사 지도 — 모임 장소 글자에서 시·도를 찾는다(PLANNING_outing-map.md).
 * 좌표(x,y)는 OutingMap 약도 viewBox(358×400) 기준. 못 찾으면 null(지도에 찍지 않음).
 */
export type Region = { key: string; x: number; y: number };

export const REGIONS: Record<string, { x: number; y: number; words: string[] }> = {
  서울: { x: 120, y: 92, words: ['서울', '남산', '성수', '한강', '북촌', '경복궁', '덕수궁', '익선', '을지로', '홍대', '연남', '서울숲', '잠실', '여의도', '이태원', '망원', '종로', '강남'] },
  인천: { x: 100, y: 112, words: ['인천', '강화', '월미'] },
  경기: { x: 146, y: 122, words: ['경기', '수원', '성남', '고양', '용인', '파주', '가평', '양평', '남양주', '의정부', '안양', '부천', '광명', '하남', '화성', '평택', '이천', '여주', '포천', '연천'] },
  강원: { x: 210, y: 96, words: ['강원', '춘천', '강릉', '속초', '양양', '평창', '정선', '원주', '동해', '삼척', '홍천', '인제'] },
  충북: { x: 172, y: 164, words: ['충북', '충청북도', '청주', '충주', '제천', '단양', '괴산', '보은', '옥천', '영동'] },
  충남: { x: 108, y: 172, words: ['충남', '충청남도', '천안', '아산', '공주', '부여', '보령', '태안', '서산', '당진', '논산'] },
  세종: { x: 138, y: 168, words: ['세종'] },
  대전: { x: 146, y: 194, words: ['대전'] },
  전북: { x: 124, y: 226, words: ['전북', '전라북도', '전주', '군산', '익산', '남원', '정읍', '고창', '부안', '무주'] },
  광주: { x: 124, y: 258, words: ['광주'] },
  전남: { x: 146, y: 282, words: ['전남', '전라남도', '여수', '순천', '목포', '담양', '보성', '광양', '해남', '구례', '완도', '진도'] },
  경북: { x: 222, y: 176, words: ['경북', '경상북도', '경주', '포항', '안동', '구미', '영주', '문경', '울릉', '영덕', '청송'] },
  대구: { x: 206, y: 222, words: ['대구'] },
  울산: { x: 250, y: 244, words: ['울산'] },
  경남: { x: 184, y: 268, words: ['경남', '경상남도', '창원', '통영', '거제', '진주', '남해', '하동', '김해', '양산', '밀양', '합천'] },
  부산: { x: 232, y: 276, words: ['부산', '해운대', '광안리', '감천', '송도해수욕장'] },
  제주: { x: 96, y: 350, words: ['제주', '서귀포', '협재', '성산', '애월', '우도'] },
};

/** 가장 앞에 나온 낱말의 지역(같은 자리면 긴 낱말). 예: "강릉 경포해변" → 강원 */
export function regionOf(location: string | null | undefined): Region | null {
  if (!location) return null;
  let best: { key: string; at: number; len: number } | null = null;
  for (const [key, r] of Object.entries(REGIONS)) {
    for (const w of r.words) {
      const at = location.indexOf(w);
      if (at < 0) continue;
      if (!best || at < best.at || (at === best.at && w.length > best.len)) best = { key, at, len: w.length };
    }
  }
  return best ? { key: best.key, x: REGIONS[best.key].x, y: REGIONS[best.key].y } : null;
}
