import { formatPlan, parsePlan, type Slot } from './plan';

export const SECONDS = [5, 8, 15, 30] as const;
/** 이어 걸 수 있는 작업 수 */
export const MAX_WORKS = 6;
export interface ExhibitOptions {
  /** 걸 작업들, 고른 차례대로. 비어 있으면 모든 사진 */
  works: number[];
  sec: number;
  fit: 'contain' | 'cover';
  caption: boolean;
  /** 날짜로 고정해 섞는다 */
  shuffle: boolean;
  /** 사진이 아주 느리게 커지거나 작아진다 */
  move: boolean;
  /** 구석에 작가 페이지 QR */
  qr: boolean;
  /** 화면과 방향이 다른 사진(가로 화면의 세로 사진)을 두 장씩 나란히 */
  pair: boolean;
  /** 한 바퀴에 한 번 작가 이름만 있는 장 */
  intro: boolean;
  /** 흰 벽 — 밝은 바탕에 여백을 두고 건다 */
  wall: 'dark' | 'white';
  /** 시간표. 비어 있으면 늘 work를 건다 */
  plan: Slot[];
  /** 같은 주소를 연 화면끼리 같은 순간에 같은 사진 */
  sync: boolean;
  /** 준비 화면 없이 바로 시작 — 전원을 켜면 이 주소를 여는 기기용 */
  start: boolean;
}

type Query = Record<string, string | string[] | undefined>;

export function parseWorkId(raw: string | null | undefined): number | null {
  return raw && /^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : null;
}

/** "3,5" → [3, 5]. 잘못된 번호와 겹친 번호는 뺀다 */
export function parseWorks(raw: string | null | undefined): number[] {
  const ids = (raw ?? '').split(',').flatMap((part) => parseWorkId(part) ?? []);
  return [...new Set(ids)].slice(0, MAX_WORKS);
}

export function parseOptions(query: Query): ExhibitOptions {
  const one = (k: string) => { const v = query[k]; return Array.isArray(v) ? v[0] : v; };
  const sec = Number(one('sec'));
  return {
    works: parseWorks(one('work')),
    sec: Number.isInteger(sec) && sec >= 3 && sec <= 600 ? sec : 8,
    fit: one('fit') === 'cover' ? 'cover' : 'contain',
    caption: one('caption') === '1',
    shuffle: one('order') === 'shuffle',
    move: one('move') === '1',
    qr: one('qr') === '1',
    pair: one('pair') === '1',
    intro: one('intro') === '1',
    wall: one('wall') === 'white' ? 'white' : 'dark',
    plan: parsePlan(one('plan')),
    sync: one('sync') === '1',
    start: one('start') === '1',
  };
}

/** 이 설정으로 바로 시작하는 주소(경로부터) */
export function exhibitPath(profileName: string, o: Omit<ExhibitOptions, 'start'>): string {
  const q = new URLSearchParams();
  if (o.works.length > 0) q.set('work', o.works.join(','));
  q.set('sec', String(o.sec));
  if (o.fit === 'cover') q.set('fit', 'cover');
  if (o.caption) q.set('caption', '1');
  if (o.shuffle) q.set('order', 'shuffle');
  if (o.move) q.set('move', '1');
  if (o.qr) q.set('qr', '1');
  if (o.pair) q.set('pair', '1');
  if (o.intro) q.set('intro', '1');
  if (o.wall === 'white') q.set('wall', 'white');
  const plan = formatPlan(o.plan);
  if (plan) q.set('plan', plan);
  if (o.sync) q.set('sync', '1');
  q.set('start', '1');
  return `/exhibit/${encodeURIComponent(profileName)}?${q.toString().replace(/%2C/g, ',')}`;   // 쉼표는 작업 번호 사이에만 나온다
}
