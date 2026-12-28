/**
 * 긴 전시실에 거는 전시들. 그림은 모두 시카고 미술관(Art Institute of Chicago)이 CC0로 공개한 원작이다
 * (2026-12-23 미술관 API에서 작품마다 is_public_domain 확인). 0번이 끝 벽의 큰 그림, 1번부터 벽에 걸린 순서.
 */
export interface Piece {
  artist: string;
  artistKo: string;
  title: string;
  ko: string;
  year: string;
  /** 미술관 작품 번호 — artic.edu/artworks/<id> */
  id: number;
  /** 가로 ÷ 세로 */
  ratio: number;
  /** 그림 속에서 찾을 것의 자리 — 왼쪽 위에서 잰 가로·세로 비율, 크게 그려졌으면 그 반지름(그림 폭의 비율) */
  seek?: { x: number; y: number; r?: number };
}

type Rgb = [number, number, number];

export interface Show {
  /** ?still=1일 때 window에 붙는 이름 */
  debug: string;
  /** public/exhibitions/<folder>/<번호>.jpg */
  folder: string;
  label: string;
  pieces: Piece[];
  /** 멀리 갈수록 잠기는 색 */
  fog: Rgb;
  wall: Rgb;
  /** 그림을 비추는 빛 */
  glow: Rgb;
  frame: Rgb;
  /** 그림 둘레의 흰 여백(판화) */
  mat: boolean;
  chord: number[];
}

/** 뒤의 세 수는 그림마다 눈으로 잰 후지산의 자리 */
const hokusai = (title: string, ko: string, id: number, ratio: number, x: number, y: number, r?: number): Piece =>
  ({ artist: 'Katsushika Hokusai', artistKo: '가쓰시카 호쿠사이', title, ko, year: '1830–33년경', id, ratio, seek: { x, y, r } });

export const FUJI: Show = {
  debug: 'fujiRoom',
  folder: 'fuji',
  label: '긴 전시실 양쪽 벽에 호쿠사이의 후지산 판화 여덟 점이 걸려 있고, 끝 벽에 큰 파도 그림이 걸린 3D 전시장',
  pieces: [
    hokusai('Under the Wave off Kanagawa (The Great Wave)', '가나가와 해변의 높은 파도 아래', 24645, 1.46, 0.635, 0.7),
    hokusai('A Mild Breeze on a Fine Day', '맑은 날의 산들바람 (붉은 후지)', 87005, 1.458, 0.755, 0.32, 0.14),
    hokusai('Shower Below the Summit', '산 아래의 소나기', 87008, 1.446, 0.7, 0.29, 0.14),
    hokusai('Ejiri in Suruga Province', '스루가 지방의 에지리', 24800, 1.471, 0.245, 0.27),
    hokusai('Kajikazawa in Kai Province', '가이 지방의 가지카자와', 18969, 1.446, 0.66, 0.08),
    hokusai('Snowy Morning from Koishikawa', '고이시카와의 눈 내린 아침', 24704, 1.466, 0.83, 0.52),
    hokusai('Enoshima Island in Sagami Province', '사가미 지방의 에노시마', 24739, 1.461, 0.885, 0.5),
    hokusai('Sazai Hall at the Temple of the Five Hundred Arhats', '오백나한사 사자이도', 24707, 1.443, 0.44, 0.41),
    hokusai('Tatekawa River Lumberyard at Honjo', '혼조 다테카와의 목재소', 36674, 1.434, 0.865, 0.375),
  ],
  fog: [0.012, 0.02, 0.042],
  wall: [0.05, 0.075, 0.13],
  glow: [1.0, 0.95, 0.86],
  frame: [0.05, 0.04, 0.035],
  mat: true,
  chord: [98.0, 146.83, 220.0, 293.66],
};

export const PARIS: Show = {
  debug: 'parisRoom',
  folder: 'paris',
  label: '긴 전시실 양쪽 벽에 19세기 파리의 그림 여덟 점이 걸려 있고, 끝 벽에 쇠라의 큰 그림이 걸린 3D 전시장',
  pieces: [
    { artist: 'Georges Seurat', artistKo: '조르주 쇠라', title: 'A Sunday on La Grande Jatte — 1884', ko: '그랑드 자트 섬의 일요일 오후', year: '1884–86', id: 27992, ratio: 1.492 },
    { artist: 'Gustave Caillebotte', artistKo: '귀스타브 카유보트', title: 'Paris Street; Rainy Day', ko: '파리의 거리, 비 오는 날', year: '1877', id: 20684, ratio: 1.287 },
    { artist: 'Pierre-Auguste Renoir', artistKo: '피에르 오귀스트 르누아르', title: 'Two Sisters (On the Terrace)', ko: '두 자매 (테라스에서)', year: '1881', id: 14655, ratio: 0.806 },
    { artist: 'Vincent van Gogh', artistKo: '빈센트 반 고흐', title: 'The Bedroom', ko: '침실', year: '1889', id: 28560, ratio: 1.277 },
    { artist: 'Vincent van Gogh', artistKo: '빈센트 반 고흐', title: 'Self-Portrait', ko: '자화상', year: '1887', id: 80607, ratio: 0.785 },
    { artist: 'Paul Cezanne', artistKo: '폴 세잔', title: 'The Basket of Apples', ko: '사과 바구니', year: '1893년경', id: 111436, ratio: 1.253 },
    { artist: 'Henri de Toulouse-Lautrec', artistKo: '앙리 드 툴루즈 로트레크', title: 'At the Moulin Rouge', ko: '물랭 루주에서', year: '1892–95', id: 61128, ratio: 1.145 },
    { artist: 'Edgar Degas', artistKo: '에드가 드가', title: 'The Millinery Shop', ko: '모자 가게', year: '1879–86', id: 14572, ratio: 1.102 },
    { artist: 'Mary Cassatt', artistKo: '메리 카사트', title: "The Child's Bath", ko: '아이의 목욕', year: '1893', id: 111442, ratio: 0.659 },
  ],
  fog: [0.04, 0.02, 0.018],
  wall: [0.16, 0.06, 0.055],
  glow: [1.0, 0.9, 0.74],
  frame: [0.4, 0.29, 0.13],
  mat: false,
  chord: [110.0, 164.81, 220.0, 277.18],
};
