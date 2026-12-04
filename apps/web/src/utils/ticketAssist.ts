import type { TicketChecklistKey, TicketResultState } from '@happiness/api-contract';

/** 예매 준비 체크리스트(PLANNING_ticket-assist-v2.md P0-2) — 사람이 놓치기 쉬운 것들 */
export const CHECKLIST: { key: TicketChecklistKey; label: string; hint: string }[] = [
  { key: 'LOGIN', label: '예매처 로그인', hint: '오픈 10분 전에 다시 로그인해 두세요' },
  { key: 'VERIFY', label: '본인인증·회원 등급', hint: '인증이 만료되면 예매 버튼이 안 눌려요' },
  { key: 'PAYMENT', label: '결제수단 등록', hint: '카드·간편결제를 미리 등록' },
  { key: 'ROUND', label: '회차·날짜 고르기', hint: '1순위 회차를 정해 두기' },
  { key: 'TOGETHER', label: '같이 갈 인원 확인', hint: '연석 매수를 미리 정하기' },
  { key: 'FANCLUB', label: '팬클럽 인증', hint: '선예매 단계가 있을 때만' },
];

/** 팬클럽 단계가 있을 때만 팬클럽 항목을 보인다 */
export function checklistFor(phaseNames: string[]) {
  const fan = phaseNames.some((n) => n.includes('팬클럽'));
  return CHECKLIST.filter((c) => c.key !== 'FANCLUB' || fan);
}

export type TicketStage = 'prepare' | 'imminent' | 'go' | 'after';

/**
 * 카드 단계 — 다음 오픈까지 1분 넘게: 준비, 1분 안: 오픈 직전, 오픈 뒤 3분: 지금 누르기, 그 뒤: 결과.
 * sinceLastOpenMs = 가장 최근에 지난 오픈 시각부터 지난 시간(없으면 null).
 */
export function ticketStage(remainingMs: number | null, sinceLastOpenMs: number | null): TicketStage {
  if (sinceLastOpenMs != null && sinceLastOpenMs >= 0 && sinceLastOpenMs < 3 * 60000) return 'go';
  if (remainingMs != null && remainingMs <= 60000) return 'imminent';
  if (remainingMs != null) return sinceLastOpenMs != null ? 'after' : 'prepare';
  return sinceLastOpenMs != null ? 'after' : 'prepare';
}

export const RESULT_LABELS: Record<TicketResultState, string> = {
  GOT: '됐어요',
  WAITING: '취소표 기다려요',
  FAILED: '실패',
};
