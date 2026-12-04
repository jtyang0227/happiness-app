import { createHash } from 'node:crypto';

/**
 * 카나리(일부 회원에게만 먼저 켜기) — PLANNING_canary-release.md.
 *
 * 회원 id + 플래그 이름을 해시해 0~99 칸(bucket)에 넣고, 칸 번호가 비율보다 작으면 켠다.
 *  - 같은 회원은 언제나 같은 칸 → 새로고침해도 켜졌다 꺼졌다 하지 않는다(고정).
 *  - 비율을 5 → 25로 올리면 처음 5%는 그대로 켜져 있고 20%만 새로 켜진다(단조 증가).
 *  - 플래그 이름을 섞어서, 매번 같은 회원들만 실험 대상이 되지 않는다.
 * 비로그인은 칸이 없으니 100%일 때만 켠다.
 */

/** 알려진 플래그와 기본 비율. 새 기능을 카나리로 내보내려면 여기에 한 줄 추가한다. */
export const CANARY_FLAGS = {
  /** 출사 상세 색 사냥 카드(웹) — 이미 전원에게 켜진 기능을 예시로 등록 */
  colorHunt: { percent: 100, description: '출사 상세 색 사냥 카드' },
} as const satisfies Record<string, { percent: number; description: string }>;

export type CanaryFlag = keyof typeof CANARY_FLAGS;

export interface CanaryRule {
  percent: number;
  /** 비율과 무관하게 항상 켜는 회원 id(개발자·내부 테스트 계정) */
  allow: Set<number>;
}

/** 회원 하나가 플래그에서 받는 칸 번호 0~99 */
export function bucketOf(flag: string, memberId: number): number {
  const h = createHash('sha256').update(`${flag}:${memberId}`).digest();
  return h.readUInt32BE(0) % 100;
}

function clampPercent(v: number) {
  return Math.min(100, Math.max(0, Math.round(v)));
}

/**
 * 환경 변수 `CANARY` 읽기. 형식: `플래그=비율[:id|id],…`
 *   CANARY="colorHunt=5"            → 5%
 *   CANARY="colorHunt=0:12|34"      → 꺼짐, 단 회원 12·34는 켬
 * 모르는 플래그·잘못된 값은 건너뛰고 warnings에 담는다(서버는 기본값으로 뜬다).
 */
export function parseCanaryEnv(raw: string | undefined): { rules: Map<string, CanaryRule>; warnings: string[] } {
  const rules = new Map<string, CanaryRule>();
  const warnings: string[] = [];
  for (const part of (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^([A-Za-z][\w-]*)=(\d{1,3})(?::([\d|]+))?$/.exec(part);
    if (!m) { warnings.push(`형식이 틀림: ${part}`); continue; }
    const [, flag, pct, ids] = m;
    if (!(flag in CANARY_FLAGS)) { warnings.push(`모르는 플래그: ${flag}`); continue; }
    const allow = new Set((ids ?? '').split('|').filter(Boolean).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0));
    rules.set(flag, { percent: clampPercent(Number(pct)), allow });
  }
  return { rules, warnings };
}

/** 이 회원(없으면 비로그인)에게 플래그가 켜졌는지 */
export function isOn(flag: CanaryFlag, memberId: number | undefined, rules: Map<string, CanaryRule>): boolean {
  const rule = rules.get(flag) ?? { percent: CANARY_FLAGS[flag].percent, allow: new Set<number>() };
  if (rule.percent >= 100) return true;
  if (memberId == null) return false;
  if (rule.allow.has(memberId)) return true;
  return bucketOf(flag, memberId) < rule.percent;
}
