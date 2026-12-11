import type { TicketNotice, TicketSummary } from '@happiness/api-contract';
import { checklistFor } from './ticketAssist';

/**
 * 공연·전시 예매 도우미(DESIGN_PROMPT_ticket-helper-agent.md) —
 * A안: 공지에서 읽은 값을 모임 만들기 칸에 합치기, C안: 예매 매니저의 단계·지금 할 일.
 */

export interface NoticeFormPart {
  title: string;
  location: string;
  startDateTime: string;
  endDateTime: string;
  recruitmentEndDateTime: string;
}
export interface NoticeApplied {
  form: NoticeFormPart;
  ticketUrl: string;
  ticketVendor: string;
  phases: { name: string; opensAt: string }[];
  /** 채운 칸 이름(안내용) */
  filled: string[];
}

/** "YYYY-MM-DDTHH:mm" 두 값 사이 시간 더하기(벽시계 그대로) */
export function addMinutes(local: string, minutes: number) {
  const d = new Date(`${local}:00Z`);
  return new Date(d.getTime() + minutes * 60000).toISOString().slice(0, 16);
}

/**
 * 공지 값을 칸에 합친다 — 공지에 값이 있는 칸만 바꾼다. 끝 시각·모집 마감은 비어 있을 때만 알아서
 * (끝 = 시작 3시간 뒤, 모집 마감 = 첫 오픈 1시간 전, 그게 지금보다 앞이면 시작 하루 전).
 */
export function applyNotice(cur: NoticeFormPart & { ticketUrl: string; ticketVendor: string; phases: { name: string; opensAt: string }[] }, n: TicketNotice, nowLocal: string): NoticeApplied {
  const form: NoticeFormPart = {
    title: cur.title, location: cur.location, startDateTime: cur.startDateTime,
    endDateTime: cur.endDateTime, recruitmentEndDateTime: cur.recruitmentEndDateTime,
  };
  const filled: string[] = [];
  if (n.title) { form.title = n.title; filled.push('제목'); }
  if (n.venue) { form.location = n.venue; filled.push('공연장'); }
  if (n.startDateTime) { form.startDateTime = n.startDateTime; filled.push('시작 일시'); }
  if (n.endDateTime) { form.endDateTime = n.endDateTime; filled.push('종료 일시'); }
  else if (form.startDateTime && (!form.endDateTime || form.endDateTime <= form.startDateTime)) {
    form.endDateTime = addMinutes(form.startDateTime, 180);
  }
  const phases = n.phases.length ? n.phases.map((p) => ({ name: p.name, opensAt: p.opensAt })) : cur.phases;
  if (n.phases.length) filled.push(`예매 오픈 ${n.phases.length}단계`);
  if (form.startDateTime && (!form.recruitmentEndDateTime || form.recruitmentEndDateTime >= form.startDateTime)) {
    const first = phases.find((p) => p.opensAt)?.opensAt;
    const beforeOpen = first ? addMinutes(first, -60) : '';
    form.recruitmentEndDateTime = beforeOpen && beforeOpen > nowLocal && beforeOpen < form.startDateTime ? beforeOpen : addMinutes(form.startDateTime, -1440);
  }
  if (n.vendor) filled.push('예매처');
  return {
    form,
    ticketUrl: n.ticketUrl || cur.ticketUrl,
    ticketVendor: n.vendor || cur.ticketVendor,
    phases,
    filled,
  };
}

export type ManagerStepKey = 'notice' | 'plan' | 'prepare' | 'open' | 'result';
export interface ManagerStep { key: ManagerStepKey; label: string; detail: string; done: boolean }
export type ManagerAction =
  | { type: 'edit' }
  | { type: 'plan' }
  | { type: 'nudge'; kind: 'PLAN' | 'RESULT'; count: number }
  | { type: 'result' }
  | { type: 'none' };
export interface ManagerNow { title: string; detail: string; action: ManagerAction }

/** 예매 매니저 — 5단계와 지금 할 일 하나. serverMs = 서버 시각 보정한 지금(ms, 벽시계 기준) */
export function managerPlan(t: TicketSummary, serverMs: number, wallToMs: (wall: string) => number): { steps: ManagerStep[]; now: ManagerNow; doneCount: number } {
  const members = Math.max(t.memberCount ?? 0, 1);
  const planned = t.plannedCount ?? 0;
  const myPlan = t.myPlan;
  const checklist = checklistFor(t.phases.map((p) => p.name));
  const myDone = myPlan ? checklist.filter((c) => myPlan.checklist.includes(c.key)).length : 0;
  const results = t.resultCounts.got + t.resultCounts.failed + t.resultCounts.waiting;
  const opens = t.phases.filter((p) => p.opensAt).map((p) => wallToMs(p.opensAt!));
  const allOpened = opens.length > 0 && opens.every((ms) => ms <= serverMs);
  const next = t.phases.find((p) => p.opensAt && wallToMs(p.opensAt) > serverMs) ?? null;

  const steps: ManagerStep[] = [
    { key: 'notice', label: '공지 확인 · 오픈 일정 등록', detail: t.phases.length ? `${t.phases.length}단계${t.vendor ? ` · ${t.vendor}` : ''}` : '아직 오픈 일정이 없어요', done: t.phases.length > 0 },
    { key: 'plan', label: `좌석 선호 모으기 (${planned}/${members})`, detail: planned >= members ? '모두 정했어요' : `${members - planned}명이 아직 안 정했어요`, done: planned >= members },
    { key: 'prepare', label: '하루 전 · 예매 준비', detail: myPlan ? `내 준비 ${myDone}/${checklist.length} · 로그인·인증·결제수단` : '로그인·인증·결제수단·예매처 시계', done: !myPlan || myDone >= checklist.length },
    { key: 'open', label: '오픈 직전 · 이 화면 켜 두기', detail: next?.opensAt ? `다음 오픈 ${next.name}` : opens.length ? '오픈 일정이 모두 지났어요' : '오픈 일정을 기다려요', done: allOpened },
    { key: 'result', label: `결과 정리 (${results}/${members})`, detail: results ? `됐어요 ${t.resultCounts.got} · 대기 ${t.resultCounts.waiting} · 실패 ${t.resultCounts.failed}` : '오픈 뒤 각자 결과를 적어요', done: results >= members },
  ];

  let now: ManagerNow;
  if (!t.phases.length) {
    now = t.canNudge
      ? { title: '예매 오픈 일정을 적어 주세요', detail: '공지 링크나 캡처를 붙여 넣으면 읽어서 채워 드려요.', action: { type: 'edit' } }
      : { title: '모임장이 오픈 일정을 정리하고 있어요', detail: '일정이 올라오면 알림으로 알려 드려요.', action: { type: 'none' } };
  } else if (!allOpened && myPlan && myPlan.items.length === 0) {
    now = { title: '내 좌석 1순위를 정해 주세요', detail: '모임원과 노리는 구역을 맞출 수 있어요.', action: { type: 'plan' } };
  } else if (!allOpened && t.canNudge && planned < members) {
    now = { title: `${members - planned}명이 좌석 1순위를 아직 안 정했어요`, detail: '알림으로 한 번 더 물어볼 수 있어요.', action: { type: 'nudge', kind: 'PLAN', count: members - planned } };
  } else if (!allOpened && myPlan && myDone < checklist.length) {
    now = { title: `예매 준비 ${myDone}/${checklist.length}`, detail: '아래 체크리스트를 오픈 전에 끝내 두세요.', action: { type: 'none' } };
  } else if (!allOpened) {
    now = { title: next ? `${next.name} 오픈을 기다려요` : '오픈을 기다려요', detail: '오픈 10분 전부터 이 화면을 켜 두면 큰 예매처 버튼이 나와요.', action: { type: 'none' } };
  } else if (myPlan && !myPlan.result) {
    now = { title: '내 예매 결과를 알려 주세요', detail: '됐어요·취소표 대기·실패 중에서 골라요.', action: { type: 'result' } };
  } else if (t.canNudge && results < members) {
    now = { title: `${members - results}명이 결과를 아직 안 적었어요`, detail: '알림으로 한 번 더 물어볼 수 있어요.', action: { type: 'nudge', kind: 'RESULT', count: members - results } };
  } else {
    now = { title: '예매가 모두 끝났어요', detail: t.resultCounts.got ? `${t.resultCounts.got}명이 표를 잡았어요.` : '결과를 모두 모았어요.', action: { type: 'none' } };
  }
  return { steps, now, doneCount: steps.filter((s) => s.done).length };
}
