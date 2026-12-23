import type { ExhibitPhoto } from './playlist';

/** 한 번에 화면에 걸리는 것 — 사진 한 장, 나란한 두 장, 또는 이름 장(사진 없음) */
export interface Frame { id: string; photos: ExhibitPhoto[] }
export const INTRO = 'intro';

/** 두 장을 놓는 방향. 가로로 긴 화면은 옆으로('row'), 세로로 긴 화면은 위아래로('column'), 정사각형에 가까우면 묶지 않는다(null) */
export type Lay = 'row' | 'column' | null;
const WIDE = 1.2;
const TALL = 0.85;   // 4:5보다 좁으면 세로 사진 — 두 장을 붙여도 16:9 화면에 들어간다

export function layFor(width: number, height: number): Lay {
  const ratio = width / height;
  return ratio >= WIDE ? 'row' : ratio <= 1 / WIDE ? 'column' : null;
}

/** 이 화면에서 혼자 걸면 양옆(위아래)이 많이 비는 사진인가 */
const turned = (p: ExhibitPhoto, lay: Lay) => p.ratio !== undefined
  && (lay === 'row' ? p.ratio <= TALL : lay === 'column' ? p.ratio >= 1 / TALL : false);

/**
 * 사진 목록을 걸 차례대로. 방향이 다른 사진은 뒤에 오는 같은 방향 사진을 앞으로 당겨 두 장씩 묶고, 짝이 없으면 혼자 건다.
 * 같은 목록·같은 화면 방향이면 어느 기기에서나 같은 결과라 '같이 넘기기'와도 맞는다.
 */
export function toFrames(photos: ExhibitPhoto[], lay: Lay, intro: boolean): Frame[] {
  const frames: Frame[] = intro && photos.length > 0 ? [{ id: INTRO, photos: [] }] : [];
  const taken = new Set<number>();
  photos.forEach((p, i) => {
    if (taken.has(p.id)) return;
    const mate = turned(p, lay) ? photos.find((q, k) => k > i && !taken.has(q.id) && turned(q, lay)) : undefined;
    if (mate) taken.add(mate.id);
    frames.push({ id: mate ? `${p.id}+${mate.id}` : String(p.id), photos: mate ? [p, mate] : [p] });
  });
  return frames;
}
