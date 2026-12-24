/**
 * 해피 에이전트 "맡기기 + 진행표" — PLANNING_happy-agent.md(메타 Muse 참고).
 * 한 줄 목표 → 계획(규칙) → 모임 만들기 → 단계별로 해피가 하거나(자동) 모임장에게 묻는다(확인).
 * 맡긴 일은 표 없이 모임장 알림 한 줄(AGENT_JOB)에 담는다.
 */
export type AgentStepKey = 'OPEN' | 'FIRST_NUDGE' | 'RECRUIT_AGAIN' | 'ANSWER' | 'CLOSE' | 'DAY_BEFORE' | 'WRAP' | 'NEXT';
/** 확인을 받아 실행할 수 있는 단계 */
export type AgentActionStep = 'FIRST_NUDGE' | 'RECRUIT_AGAIN' | 'DAY_BEFORE' | 'WRAP' | 'NEXT';
export type AgentGuessField = 'date' | 'time' | 'location' | 'count';

/** 한 줄에서 읽은 모임 초안(시각은 한국 시간 "yyyy-MM-ddTHH:mm:ss") */
export interface AgentDraft {
  title: string;
  location: string;
  startDateTime: string;
  endDateTime: string;
  recruitmentEndDateTime: string;
  maxParticipants: number;
  minParticipants: number | null;
  shootTheme: string | null;
  description: string;
  guessed: AgentGuessField[];
  missing: AgentGuessField[];
}

export interface AgentAuto {
  /** 마감 48시간 전 자리가 남으면 묻지 않고 한 번 더 알리기 */
  recruitAgain: boolean;
  /** 시작 하루 전 묻지 않고 참여자에게 안내 */
  dayBefore: boolean;
}

export interface AgentPlanStep { key: AgentStepKey; label: string; when: string; mode: 'AUTO' | 'ASK' | 'DONE' }

export interface AgentPlanRequest { text: string }
export interface AgentPlanResult {
  draft: AgentDraft;
  steps: AgentPlanStep[];
  /** 내가 연 지난 모임에서 읽은 기억(3번 이상 열었을 때만) */
  memory: string[];
  /** 먼저 물어볼 것 — 비면 바로 맡길 수 있다 */
  questions: string[];
  /** 장소를 못 정했을 때 AI가 낸 장소 후보(최대 3, 고르면 장소 칸에) — 규칙만 쓰면 빈 배열 */
  placeIdeas?: string[];
}

export interface AgentStartRequest { goal: string; draft: Omit<AgentDraft, 'guessed' | 'missing'>; auto: AgentAuto }
export interface AgentStartResult { gatheringId: number; board: AgentBoard }

export interface AgentEntrustRequest { goal?: string | null; auto: AgentAuto }
export interface AgentUpdateRequest { status?: 'ACTIVE' | 'PAUSED'; auto?: Partial<AgentAuto> }

export interface AgentConfirm {
  step: AgentActionStep;
  title: string;
  /** 보낼 글 그대로(다음 제안은 설명) */
  preview: string;
  recipientCount: number;
  actionLabel: string;
}
export interface AgentLogItem { step: AgentActionStep | 'OPEN'; text: string; at: string; automatic: boolean }
export interface AgentTodo { step: AgentStepKey; label: string; when: string; mode: 'AUTO' | 'ASK' }

export interface AgentBoard {
  /** 해피에게 맡긴 모임인지 */
  entrusted: boolean;
  /** 모임장이 지금 맡길 수 있는지(맡기지 않았을 때만 의미) */
  canEntrust: boolean;
  status: 'ACTIVE' | 'PAUSED' | 'DONE' | null;
  /** 멈춘 이유(모임장 계정 정지 등) */
  stoppedReason: string | null;
  goal: string | null;
  auto: AgentAuto;
  confirms: AgentConfirm[];
  done: AgentLogItem[];
  todo: AgentTodo[];
  memory: string[];
  /** 해피가 모임장에게 넘긴 참여자 질문 수 */
  questionCount: number;
}

export interface AgentConfirmRequest { step: AgentActionStep; action: 'DO' | 'SKIP' }
export interface AgentConfirmResult {
  board: AgentBoard;
  sent: number;
  /** 다음 제안을 누르면 열 주소(/gatherings/new?from=) */
  link: string | null;
}

/** 해피와 대화(2026-12-23, DESIGN_PROMPT_happy-chat.md) — 한 마디를 규칙으로 읽어 갈래를 고른다. 대화는 저장하지 않는다 */
export type HappyChatIntent = 'OPEN' | 'OPEN_ASK' | 'STATUS' | 'DATE_POLL' | 'INSTA' | 'HELP';
export interface HappyChatItem { gatheringId: number; title: string; detail: string; action: string; href: string }
export interface HappyChatRequest { text: string }
export interface HappyChatResult {
  intent: HappyChatIntent;
  reply: string;
  /** OPEN일 때만 — 맡기기 계획(agent/plan과 같은 모양) */
  plan: AgentPlanResult | null;
  items: HappyChatItem[];
  /** 해피가 이해한 할 일(부탁한 순서, 최대 3) — intent는 그 첫 번째 */
  tasks?: HappyChatIntent[];
  /** AI = AI가 말을 읽었다 · RULE = 규칙만(키 없음·실패·짧은 명령) */
  source?: 'AI' | 'RULE';
}

/** 해피 길잡이(2026-12-24, PROMPT_happy-app-guide.md) — 앱 어디서든 한 마디 → 길 안내·화면 설명·다음 할 일·막힘 도움·모임 맡기기. 로그인 없어도 된다(다음 할 일·맡기기만 로그인) */
export type HappyGuideKind = 'GUIDE' | 'SCREEN' | 'NEXT' | 'ERROR' | 'AGENT' | 'HELP';
/** 앱 안내 표의 한 줄 — path는 앱 안 주소만 */
export interface HappyGuideLink { id: string; name: string; path: string }
export interface HappyGuideRequest {
  text: string;
  /** 지금 화면(경로 + tab만 보낸다, 다른 쿼리는 서버가 버림) */
  screen?: string;
}
export interface HappyGuideResult {
  kind: HappyGuideKind;
  reply: string;
  links: HappyGuideLink[];
  steps: string[];
  /** kind AGENT일 때 — 모임 맡기기 답(agent/chat과 같은 모양) */
  agent: HappyChatResult | null;
  source: 'AI' | 'RULE';
}
