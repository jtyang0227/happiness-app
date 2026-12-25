/** 하늘과 땅의 색 한 벌. 분위기를 바꾸려면 아래 LOOK 한 줄만 바꾼다 */
type Tone = [number, number, number];

export interface Look {
  low: Tone; mid: Tone; top: Tone;
  hill: Tone; mist: Tone; sun: Tone; glow: Tone;
  bloom: Tone; shade: Tone; bark: Tone; ground: Tone;
  /** 노출 · 별 · 안개 · 내려오는 지구의 도시 불빛 */
  exposure: number; stars: number; haze: number; night: number;
}

export const LOOKS = {
  /** 해 질 녘 */
  dusk: {
    low: [0.98, 0.6, 0.46], mid: [0.46, 0.38, 0.54], top: [0.045, 0.07, 0.17],
    hill: [0.05, 0.045, 0.075], mist: [0.8, 0.47, 0.42], sun: [0.75, -0.25, 0.62], glow: [1, 0.56, 0.32],
    bloom: [1, 0.62, 0.66], shade: [0.36, 0.17, 0.25], bark: [0.045, 0.028, 0.03], ground: [0.1, 0.055, 0.06],
    exposure: 0.62, stars: 0.5, haze: 0.06, night: 0.5,
  },
  /** 깊은 밤 */
  night: {
    low: [0.035, 0.075, 0.13], mid: [0.012, 0.03, 0.075], top: [0.003, 0.007, 0.022],
    hill: [0.004, 0.009, 0.018], mist: [0.05, 0.1, 0.16], sun: [-0.8, 0.5, 0.35], glow: [0.16, 0.26, 0.42],
    bloom: [0.5, 0.52, 0.72], shade: [0.07, 0.08, 0.16], bark: [0.008, 0.009, 0.014], ground: [0.018, 0.022, 0.036],
    exposure: 1.05, stars: 1.5, haze: 0, night: 1.4,
  },
  /** 안개 낀 새벽 */
  dawn: {
    low: [0.9, 0.8, 0.76], mid: [0.62, 0.71, 0.78], top: [0.3, 0.44, 0.56],
    hill: [0.12, 0.2, 0.26], mist: [0.8, 0.79, 0.8], sun: [0.5, 0.2, 0.75], glow: [0.95, 0.84, 0.76],
    bloom: [1, 0.87, 0.88], shade: [0.62, 0.47, 0.52], bark: [0.14, 0.115, 0.115], ground: [0.36, 0.33, 0.32],
    exposure: 0.66, stars: 0, haze: 0.3, night: 0,
  },
} satisfies Record<string, Look>;

/** 지금 방의 분위기 — 'dusk' | 'night' | 'dawn' */
export const LOOK: keyof typeof LOOKS = 'night';
