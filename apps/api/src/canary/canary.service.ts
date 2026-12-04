import { Injectable, Logger } from '@nestjs/common';
import { CANARY_FLAGS, CanaryFlag, CanaryRule, isOn, parseCanaryEnv } from './canary.js';

/** 서버가 뜰 때 `CANARY` 환경 변수를 한 번 읽는다. 비율을 바꾸려면 환경 변수를 고치고 재시작한다. */
@Injectable()
export class CanaryService {
  private readonly log = new Logger('Canary');
  private readonly rules: Map<string, CanaryRule>;

  constructor() {
    const { rules, warnings } = parseCanaryEnv(process.env.CANARY);
    this.rules = rules;
    for (const w of warnings) this.log.warn(`CANARY 무시: ${w}`);
    const summary = (Object.keys(CANARY_FLAGS) as CanaryFlag[])
      .map((f) => `${f}=${this.rules.get(f)?.percent ?? CANARY_FLAGS[f].percent}%`).join(', ');
    this.log.log(`카나리 비율: ${summary}`);
  }

  /** 서버 코드에서: `if (this.canary.isOn('newThing', user?.id)) { 새 경로 } else { 기존 경로 }` */
  isOn(flag: CanaryFlag, memberId: number | undefined): boolean {
    return isOn(flag, memberId, this.rules);
  }

  /** 이 회원에게 켜진 플래그 전체 — 웹이 화면 분기에 쓴다 */
  flagsFor(memberId: number | undefined): Record<CanaryFlag, boolean> {
    const out = {} as Record<CanaryFlag, boolean>;
    for (const f of Object.keys(CANARY_FLAGS) as CanaryFlag[]) out[f] = this.isOn(f, memberId);
    return out;
  }
}
