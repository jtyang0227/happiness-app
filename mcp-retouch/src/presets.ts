/**
 * 영상 "얼굴을 예쁘게 만들어주는 인물 사진 보정 팁 (이보토 실전 보정)"(감송필름)의 설정을
 * Retouch4me 플러그인 값으로 옮긴 프리셋.
 *
 * 영상의 원칙: 색은 밝기·톤·화이트밸런스·틴트만, 나머지는 "아주 약하게". 피부톤 보정은 사진을 AI처럼
 * 만드는 가장 큰 원인이라 쓰지 않는다. 기름기 제거는 하이라이트를 죽이니 약하게.
 *
 * 값 범위(Retouch4me task.html): Alpha 1 = 플러그인 100%.
 *   Heal [0,1] · Stray Hairs [0,1] · Eye Vessels [0,1] · Eye Brilliance [0,2]
 *   Mattifier [0,1] · Dodge Burn [0,2](Alpha2 Warmth [0,1]) · Skin Tone [0,2] · Portrait Volumes [0,2]
 */

export interface RetouchTask {
  Plugin: string;
  Scale?: number;
  Alpha1?: number;
  Alpha2?: number;
  Layer?: number;
  [key: string]: unknown;
}

/** 플러그인별 Alpha1 최댓값 — 사용자가 준 값을 이 범위로 자른다. */
export const ALPHA1_MAX: Record<string, number> = {
  Heal: 1,
  "Stray Hairs": 1,
  "Eye Vessels": 1,
  "Eye Brilliance": 2,
  "White Teeth": 1,
  Mattifier: 1,
  "Dodge Burn": 2,
  "Skin Tone": 2,
  "Portrait Volumes": 2,
};

/** Retouch4me 문서가 권장하는 작업 순서(task.html 표 순서). */
export const PLUGIN_ORDER = [
  "Skin Mask",
  "Clean Backdrop",
  "Remove Background",
  "Heal",
  "Fabric",
  "Dust",
  "Stray Hairs",
  "Eye Vessels",
  "Eye Brilliance",
  "White Teeth",
  "Mattifier",
  "Dodge Burn",
  "Skin Tone",
  "Portrait Volumes",
  "Face Detection",
  "Face Lifting",
  "Glasses Anti Glare",
  "Color Correction",
  "Crop",
];

export interface Preset {
  name: string;
  label: string;
  description: string;
  /** 플러그인 이름 → Alpha1 (0이면 빠진다) */
  alpha: Record<string, number>;
}

export const PRESETS: Record<string, Preset> = {
  natural: {
    name: "natural",
    label: "영상 방식 — 자연스러운 마무리",
    description:
      "잡티 제거, 눈 실핏줄 제거, 눈 밝기 아주 약하게(+5~10 느낌), 잔머리 정리, 기름기 약하게, 닷지앤번·입체감 아주 약하게. 피부톤 보정은 끔.",
    alpha: {
      Heal: 0.8,
      "Stray Hairs": 0.6,
      "Eye Vessels": 1.0,
      "Eye Brilliance": 0.15,
      Mattifier: 0.3,
      "Dodge Burn": 0.3,
      "Portrait Volumes": 0.2,
    },
  },
  smile: {
    name: "smile",
    label: "웃는 사진용 — 더 가볍게",
    description:
      "natural과 같지만 기름기 제거와 입체감을 더 줄인다. 영상: 웃는 얼굴은 팔자주름·하이라이트를 지우면 부자연스러워진다.",
    alpha: {
      Heal: 0.7,
      "Stray Hairs": 0.5,
      "Eye Vessels": 1.0,
      "Eye Brilliance": 0.1,
      Mattifier: 0.15,
      "Dodge Burn": 0.2,
    },
  },
  minimal: {
    name: "minimal",
    label: "최소 — 잡티·실핏줄만",
    description: "배우 프로필처럼 얼굴을 거의 건드리지 않을 때. 잡티와 눈 실핏줄만 지운다.",
    alpha: {
      Heal: 0.6,
      "Eye Vessels": 1.0,
    },
  },
};

export type ColorCorrection = "none" | "exposure" | "exposure_wb";

export interface BuildOptions {
  preset: string;
  /** 프리셋 전체 세기 배율(0~1.5). 1 = 프리셋 그대로 */
  strength?: number;
  /** 플러그인별 Alpha1 덮어쓰기. 0이면 그 플러그인을 뺀다 */
  overrides?: Record<string, number>;
  /** 0 자동 · 1 얼굴 클로즈업 · 2 상반신 · 3 전신 */
  scale?: number;
  glasses?: boolean;
  colorCorrection?: ColorCorrection;
}

export interface BuiltPayload {
  payload: { mode: "professional"; outputFormat: "jpeg"; tasks: RetouchTask[] };
  warnings: string[];
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export function buildPayload(opts: BuildOptions): BuiltPayload {
  const preset = PRESETS[opts.preset];
  if (!preset) {
    throw new Error(`모르는 프리셋: ${opts.preset} (가능: ${Object.keys(PRESETS).join(", ")})`);
  }
  const warnings: string[] = [];
  const strength = Math.min(1.5, Math.max(0, opts.strength ?? 1));
  const scale = opts.scale ?? 0;

  const alpha: Record<string, number> = {};
  for (const [plugin, value] of Object.entries(preset.alpha)) alpha[plugin] = value * strength;
  for (const [plugin, value] of Object.entries(opts.overrides ?? {})) {
    if (!(plugin in ALPHA1_MAX)) {
      warnings.push(`${plugin}: 지원하지 않는 플러그인이라 무시했어요 (가능: ${Object.keys(ALPHA1_MAX).join(", ")})`);
      continue;
    }
    alpha[plugin] = value;
  }
  if ((alpha["Skin Tone"] ?? 0) > 0) {
    warnings.push("Skin Tone(피부톤 보정)을 켰어요. 영상에서는 사진을 AI처럼 만드는 가장 큰 원인이라 끄기를 권해요.");
  }

  const tasks: RetouchTask[] = [];
  for (const [plugin, raw] of Object.entries(alpha)) {
    const max = ALPHA1_MAX[plugin];
    const value = Math.min(max, Math.max(0, raw));
    if (value !== raw) warnings.push(`${plugin}: ${raw}을(를) 허용 범위 0~${max}로 맞췄어요`);
    if (value <= 0) continue;
    const task: RetouchTask = { Plugin: plugin, Scale: scale, Alpha1: round(value) };
    if (plugin === "Dodge Burn") task.Alpha2 = 0; // Warmth: 색을 바꾸지 않는다(영상 원칙)
    if (plugin === "White Teeth") task.Alpha2 = 0;
    tasks.push(task);
  }

  if (opts.glasses) {
    tasks.push({ Plugin: "Face Detection" });
    tasks.push({ Plugin: "Glasses Anti Glare", "Glasses Glare Removal": 1.0 });
  }

  if (opts.colorCorrection && opts.colorCorrection !== "none") {
    tasks.push({
      Plugin: "Color Correction",
      "User Params": {
        AI: { "Color Correction Mode": opts.colorCorrection === "exposure" ? "Exposure only" : "Exposure & WB" },
        Basic: { "Enable Basic": true },
      },
    });
  }

  tasks.sort((a, b) => PLUGIN_ORDER.indexOf(a.Plugin) - PLUGIN_ORDER.indexOf(b.Plugin));
  if (tasks.length === 0) throw new Error("적용할 보정이 하나도 없어요 (모든 값이 0).");
  return { payload: { mode: "professional", outputFormat: "jpeg", tasks }, warnings };
}

/** 영상에 나오지만 Retouch4me에 없는 기능 — 사용자에게 알려 주기용 */
export const NOT_AVAILABLE = [
  "AI 얼굴 라인 좌우 맞추기",
  "머리 크기·목 길이·승모근 체형 보정",
  "피부 질감·해상도 되살리기(보정 뒤 Lightroom 텍스처·선명도 +로 대신)",
  "팔자주름만 따로 줄이기",
];
