/**
 * 사진의 "결"(color_mood 11가지) 묶음 계산 — 작가의 결(포트폴리오), 작업의 결 맞추기(시리즈 사진 관리).
 * 기획: 프로젝트 파일 photo-mood/PLANNING_photo-mood-gyeol.md (A2 결 카드 3장 + B 튀는 사진 표시)
 * 서버 집계 없이 이미 받은 사진 목록(포트폴리오·시리즈 상세 응답의 colorMood)으로 계산한다.
 */

export interface GyeolShare { mood: string; count: number; share: number }

/** 결이 있는 사진이 이보다 적으면 작가의 결을 숨긴다(표본이 적으면 오해) */
export const MIN_GYEOL_PHOTOS = 5;

/** 결별 장수·비율, 많은 순(동점은 먼저 나온 순). colorMood 없는 사진은 뺀다 */
export function gyeolShares(photos: { colorMood?: string | null }[] = []): GyeolShare[] {
  const counts = new Map<string, number>();
  for (const p of photos) if (p?.colorMood) counts.set(p.colorMood, (counts.get(p.colorMood) ?? 0) + 1);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return [...counts.entries()]
    .map(([mood, count]) => ({ mood, count, share: total ? count / total : 0 }))
    .sort((a, b) => b.count - a.count);
}

/** 그 결의 대표 사진 — 좋아요 많은 순, 같으면 목록 앞(최신)쪽 */
export function representativePhoto<T extends { colorMood?: string | null; likesCount?: number | null }>(photos: T[], mood: string): T | null {
  let best: T | null = null;
  for (const p of photos) {
    if (p?.colorMood !== mood) continue;
    if (!best || (p.likesCount ?? 0) > (best.likesCount ?? 0)) best = p;
  }
  return best;
}

/** 작가의 결 카드 — 상위 3개(5장 미만이면 빈 배열), 10% 미만 결은 카드로 만들지 않는다(1개는 항상) */
export function authorGyeol<T extends { colorMood?: string | null; likesCount?: number | null }>(photos: T[] = []) {
  const shares = gyeolShares(photos);
  const total = shares.reduce((a, s) => a + s.count, 0);
  if (total < MIN_GYEOL_PHOTOS) return [];
  return shares
    .filter((s, i) => i === 0 || s.share >= 0.1)
    .slice(0, 3)
    .map((s) => ({ ...s, photo: representativePhoto(photos, s.mood) }));
}

/**
 * 결 가족 — 이름이 달라도 함께 놓으면 어울리는 결끼리 묶는다(튀는 사진 판단용).
 * 따뜻한 색·차가운 색·초록·무채색·어두운 톤
 */
const FAMILY: Record<string, string> = {
  WARM: 'warm', ENERGETIC: 'warm', ROMANTIC: 'warm', VIBRANT: 'warm',
  COOL: 'cool', SERENE: 'cool',
  NATURAL: 'green',
  MUTED: 'neutral', MONOCHROME: 'neutral', CLEAN: 'neutral',
  DRAMATIC: 'dark',
};
export const gyeolFamily = (mood?: string | null) => (mood ? FAMILY[mood] ?? mood : null);

/**
 * 작업 안에서 결이 튀는 사진 id — 결 있는 사진 4장 이상, 가장 큰 결 가족이 절반 이상일 때만,
 * 그 사진의 가족이 25% 이하이면 "튐". 고르게 섞인 작업은 아무것도 표시하지 않는다.
 */
export function gyeolOutliers(photos: { id: number | string; colorMood?: string | null }[] = []): Set<number | string> {
  const withMood = photos.filter((p) => p?.colorMood);
  const out = new Set<number | string>();
  if (withMood.length < 4) return out;
  const fam = new Map<string, number>();
  for (const p of withMood) { const f = gyeolFamily(p.colorMood)!; fam.set(f, (fam.get(f) ?? 0) + 1); }
  const top = Math.max(...fam.values());
  if (top / withMood.length < 0.5) return out;
  for (const p of withMood) {
    if ((fam.get(gyeolFamily(p.colorMood)!) ?? 0) / withMood.length <= 0.25) out.add(p.id);
  }
  return out;
}
