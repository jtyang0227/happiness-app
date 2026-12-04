import { useEffect, useState } from 'react';
import type { TicketSummary } from '@happiness/api-contract';
import { clockOffset, kstWallToEpoch } from '../utils/serverClock';

/**
 * 티켓 요약의 다음 오픈 단계까지 남은 시간(ms) — serverNow로 기기 시계를 보정해 1초마다 갱신.
 * 오픈 시각이 지나면 다음 단계로 넘어간다(다시 불러오지 않아도). 다음 단계가 없으면 phase null.
 */
export default function useTicketClock(ticket: TicketSummary | null, receivedAt: number, vendorOffsetMs = 0) {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!ticket) return { phase: null, remainingMs: 0, serverMs: tick };
  // vendorOffsetMs: 예매처 시계 - 우리 서버 시계(예매처 시각을 읽었을 때만, 아니면 0)
  const serverMs = tick + clockOffset(ticket.serverNow, receivedAt) + vendorOffsetMs;
  const phase = ticket.phases.find((p) => kstWallToEpoch(p.opensAt) > serverMs) ?? null;
  return { phase, remainingMs: phase ? kstWallToEpoch(phase.opensAt) - serverMs : 0, serverMs };
}
