/** 첫 화면 사진 벽에 걸 사진 고르기 (DESIGN_PROMPT_home-exhibition-wall.md) */
export type WallPhoto = {
  key: string;
  src: string;
  title: string;
  by: string;
  /** 회원 사진이면 원래 사진(크게 보는 창에 쓴다). 기본 그림이면 null */
  photo: any | null;
};

const MOST = 12;
/** 이보다 적으면 기본 그림을 섞는다 */
const FEW = 3;

/** 기본 그림 — apps/wall/tools/landscapes에서 그린다. 어두운 장면과 밝은 장면이 번갈아 걸리는 차례 */
const SCENES = [
  ['lake', '겨울밤 호수'], ['desert', '모래 언덕'], ['rain', '비 오는 거리'], ['blossom', '벚꽃 핀 개울'],
  ['ridge', '새벽 능선'], ['sea', '해 질 녘 바다'], ['stairs', '나선 계단'],
];
/** 지금 시각에 어울리는 장면이 먼저 걸린다. 차례는 그대로 돌리므로 밝고 어두운 순서는 지켜진다 */
export function sceneAt(hour: number): string {
  if (hour >= 5 && hour < 9) return 'ridge';
  if (hour >= 9 && hour < 12) return 'blossom';
  if (hour >= 12 && hour < 14) return 'stairs';
  if (hour >= 14 && hour < 16) return 'desert';
  if (hour >= 16 && hour < 19) return 'sea';
  return hour >= 19 && hour < 23 ? 'rain' : 'lake';
}
const START = SCENES.findIndex(([name]) => name === sceneAt(new Date().getHours()));
const scenes = (tail: string): WallPhoto[] => [...SCENES.slice(START), ...SCENES.slice(0, START)].map(([name, title]) => ({
  key: `base-${name}${tail}`, src: `/wall/base/${name}${tail}.webp`, title, by: '기본 그림', photo: null,
}));
const WIDE = scenes('');
const TALL = scenes('-tall');

/** 가로로 긴 벽과 세로로 긴 벽(휴대폰)은 같은 장면을 따로 그린 그림을 건다 */
export const basePhotos = (wallRatio: number): WallPhoto[] => (wallRatio >= 1 ? WIDE : TALL);

function ratioOf(photo: any): number {
  const m = /^(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)$/.exec(String(photo?.imageRatio || '').trim());
  return m && Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : 1;
}

/**
 * 벽 모양(가로/세로)에 가까운 사진부터 최대 12장, 한 작가가 이어지지 않게 돌아가며 건다.
 * 벽을 가득 채우므로 모양이 많이 다른 사진(가로 벽의 세로 사진)은 잘려 보여 뒤로 보낸다.
 */
export function pickWallPhotos(photos: any[], wallRatio: number): WallPhoto[] {
  const wide = wallRatio >= 1;
  const usable = photos.filter(p => p?.id && (p.imageUrl || p.thumbnailUrl));
  const fits = (p: any) => (wide ? ratioOf(p) >= 1.2 : ratioOf(p) <= 1);
  const byAuthor = new Map<string, any[]>();
  for (const p of [...usable.filter(fits), ...usable.filter(p => !fits(p))]) {
    const who = String(p.memberId ?? '');
    byAuthor.set(who, [...(byAuthor.get(who) || []), p]);
  }
  const turn: any[] = [];
  for (let i = 0; turn.length < usable.length; i++) {
    byAuthor.forEach(list => { if (list[i]) turn.push(list[i]); });
  }
  // 모양이 맞는 사진이 충분하면 그것만 건다
  const good = turn.filter(fits);
  const picked = (good.length >= FEW ? good : [...good, ...turn.filter(p => !fits(p))]).slice(0, MOST);
  const mine = picked.map(p => ({
    key: `photo-${p.id}`, src: p.imageUrl || p.thumbnailUrl, title: p.title || '제목 없는 사진', by: p.memberName || '', photo: p,
  }));
  return mine.length >= FEW ? mine : [...mine, ...basePhotos(wallRatio)];
}
