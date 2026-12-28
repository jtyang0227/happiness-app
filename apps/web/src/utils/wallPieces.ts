/** 사진 벽의 작품들 — key는 apps/wall/scripts/piece.gd의 KINDS와 같아야 한다 */
export type WallPiece = 'sand' | 'pond' | 'silk' | 'pane' | 'scales' | 'ink' | 'strings';
/** tour = 사진 세 장마다 다음 작품으로 바꿔 건다 */
export type WallShow = WallPiece | 'tour';

export const WALL_PIECES: { key: WallPiece; title: string; hint: string; text: string; alt: string }[] = [
  {
    key: 'pane', title: '유리창', hint: '유리를 닦아 보세요',
    text: '손이 닿으면 비가 와요. 뿌연 유리를 닦으면 사진이 보이고, 가만히 두면 맑게 개요.',
    alt: '빗방울이 맺힌 밤 유리창에 손으로 닦아 낸 자국이 남은 장면',
  },
  {
    key: 'scales', title: '비늘', hint: '비늘을 쓸어 넘겨 보세요',
    text: '벽이 반짝이는 비늘 수천 장으로 덮여 있어요. 쓸면 비늘이 뒤집히며 다음 사진이 드러나요.',
    alt: '산등성이 사진을 덮은 비늘이 뒤집히며 해 질 녘 바다 사진이 드러나는 장면',
  },
  {
    key: 'ink', title: '먹', hint: '붓으로 그어 보세요',
    text: '한지에 그린 수묵화예요. 다가가면 색이 스미고, 손으로 그으면 붓질 자리에서 다음 사진이 피어나요.',
    alt: '한지에 번진 산등성이 그림 위로 굵은 붓질을 따라 해 질 녘 바다가 피어나고 먹이 흘러내리는 장면',
  },
  {
    key: 'strings', title: '현', hint: '줄을 훑어 보세요',
    text: '사진이 벽 위아래로 맨 줄 수백 가닥에 실려 있어요. 훑으면 줄이 떨리며 다음 사진이 돌아 나와요.',
    alt: '산등성이 사진을 실은 팽팽한 줄들이 떨리며 그 자리에서 해 질 녘 바다가 돌아 나오는 장면',
  },
  {
    key: 'silk', title: '비단', hint: '천을 젖혀 보세요',
    text: '사진을 짠 얇은 비단이 바람에 흔들려요. 젖히면 뒤에 걸린 다음 사진이 보여요.',
    alt: '산등성이 사진을 짠 비단이 갈라지며 그 사이로 해 질 녘 바다가 보이는 장면',
  },
  {
    key: 'pond', title: '수면', hint: '물을 저어 보세요',
    text: '사진이 물 위에 떠 있어요. 저으면 물결을 따라 다음 사진이 번져 나와요.',
    alt: '해 질 녘 바다 사진이 물결을 따라 겹겹이 번지며 다음 사진과 섞이는 장면',
  },
  {
    key: 'sand', title: '모래', hint: '사진을 쓸어 보세요',
    text: '사진이 빛나는 알갱이로 되어 있어요. 쓸면 흩어졌다가 다음 사진으로 모여요.',
    alt: '모래 언덕 사진이 빛나는 알갱이로 흩날리는 장면',
  },
];
