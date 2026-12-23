import type { ExhibitPhoto, ExhibitPlaylist } from './playlist';

/** 한 번에 화면에 걸리는 것 — 사진 한 장, 나란한 두 장, 또는 이름 장(사진 없음). work = 이 장면이 속한 작업 제목 */
export interface Frame { id: string; photos: ExhibitPhoto[]; work?: string | null }
export const INTRO = 'intro';

/** 이어 거는 묶음 하나 — 작업 하나, 또는 모든 사진(title 없음) */
export interface Hang { key: string; title: string | null; photos: ExhibitPhoto[] }

/** 받은 목록들을 건 차례대로 묶음으로. 앞 묶음에 나온 사진은 뒤에서 빼고(장면 id가 겹치지 않게), 빈 묶음은 뺀다 */
export function toHangs(lists: ExhibitPlaylist[]): Hang[] {
  const seen = new Set<number>();
  return lists.flatMap((list): Hang[] => {
    const photos = list.photos.filter((p) => !seen.has(p.id));
    photos.forEach((p) => seen.add(p.id));
    return photos.length > 0 ? [{ key: String(list.work?.id ?? 'all'), title: list.work?.title ?? null, photos }] : [];
  });
}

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

/** 묶음마다 장면을 만들어 잇는다. 섞기(order)·두 장 묶기는 묶음 안에서만 — 작업 차례는 고른 대로. 이름 장은 묶음마다 맨 앞 */
export function hangFrames(hangs: Hang[], lay: Lay, intro: boolean, order: (photos: ExhibitPhoto[]) => ExhibitPhoto[] = (p) => p): Frame[] {
  return hangs.flatMap((h) => toFrames(order(h.photos), lay, intro).map((f) => ({
    ...f, id: f.id === INTRO && hangs.length > 1 ? `${INTRO}:${h.key}` : f.id, work: h.title,
  })));
}
