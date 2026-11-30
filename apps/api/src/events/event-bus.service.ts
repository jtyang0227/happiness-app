import { Injectable, Logger } from '@nestjs/common';
import type { StreamEvent } from '@happiness/api-contract';

type Listener = (e: StreamEvent) => void;
interface Sub { listener: Listener; close: () => void }

/** 회원당 동시 스트림 상한(탭 여러 개). 넘으면 가장 오래된 연결을 닫는다. */
export const MAX_STREAMS_PER_MEMBER = 5;

/**
 * 프로세스 안 이벤트 버스 — 회원 id별 구독자에게 신호를 보낸다.
 * 다른 프로세스(별도 배치 실행·인스턴스 여러 개)에서 생긴 일은 오지 않는다 → 클라이언트가 5분마다 재동기화해 메운다
 * (PLANNING_realtime-sse.md 3-2, 사용자 결정 2026-11-29).
 */
@Injectable()
export class EventBus {
  private readonly log = new Logger('EventBus');
  private readonly subs = new Map<number, Sub[]>();

  subscribe(memberId: number, listener: Listener, close: () => void): () => void {
    const list = this.subs.get(memberId) ?? [];
    const sub: Sub = { listener, close };
    list.push(sub);
    this.subs.set(memberId, list);
    while (list.length > MAX_STREAMS_PER_MEMBER) list.shift()!.close();
    return () => {
      const cur = this.subs.get(memberId);
      if (!cur) return;
      const next = cur.filter((s) => s !== sub);
      if (next.length) this.subs.set(memberId, next);
      else this.subs.delete(memberId);
    };
  }

  /** 신호 보내기 — 받는 사람이 없으면 아무 일도 없다. 실패는 호출한 요청에 영향을 주지 않는다. */
  emit(memberIds: number | bigint | Array<number | bigint>, event: StreamEvent) {
    for (const raw of Array.isArray(memberIds) ? memberIds : [memberIds]) {
      for (const s of this.subs.get(Number(raw)) ?? []) {
        try {
          s.listener(event);
        } catch (e) {
          this.log.warn(`스트림 전송 실패: ${(e as Error).message}`);
        }
      }
    }
  }

  /** 테스트·점검용 */
  subscriberCount(memberId?: number) {
    if (memberId != null) return this.subs.get(memberId)?.length ?? 0;
    let n = 0;
    for (const l of this.subs.values()) n += l.length;
    return n;
  }
}
