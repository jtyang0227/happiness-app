import type {
  AgentActionStep, AgentAuto, AgentBoard, AgentConfirmResult, AgentPlanResult, AgentStartResult,
} from '@happiness/api-contract';
import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { AppError } from '../common/app-error.js';
import { jsonBool, jsonString } from '../common/json-body.js';
import { GatheringAgentService } from './gathering-agent.service.js';

const STEPS: AgentActionStep[] = ['FIRST_NUDGE', 'RECRUIT_AGAIN', 'DAY_BEFORE', 'WRAP', 'NEXT'];
const clean = (s: string | null) => (s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

function readAuto(v: unknown, partial: boolean): Partial<AgentAuto> {
  if (v == null) {
    if (partial) return {};
    throw AppError.status(400, 'auto가 필요해요.');
  }
  if (typeof v !== 'object' || Array.isArray(v)) throw AppError.status(400, 'auto 형식이 맞지 않아요.');
  const o = v as Record<string, unknown>;
  const recruitAgain = jsonBool(o.recruitAgain, 'auto.recruitAgain');
  const dayBefore = jsonBool(o.dayBefore, 'auto.dayBefore');
  if (!partial && (recruitAgain == null || dayBefore == null)) throw AppError.status(400, 'auto.recruitAgain·dayBefore가 필요해요.');
  return { ...(recruitAgain != null ? { recruitAgain } : {}), ...(dayBefore != null ? { dayBefore } : {}) };
}

/** 해피 에이전트 — 맡기기 + 진행표(PLANNING_happy-agent.md). 모두 로그인 필요, 진행표·확인은 모임장만. */
@Controller('api/gatherings')
export class GatheringAgentController {
  constructor(private readonly agent: GatheringAgentService) {}

  @Post('agent/plan')
  @HttpCode(200)
  async plan(@Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<AgentPlanResult> {
    const text = clean(jsonString((b ?? {}).text, 'text'));
    if (text.length < 2 || text.length > 200) throw AppError.status(400, '하고 싶은 모임을 2~200자로 적어 주세요.');
    return (await this.agent.plan(user.id, text)) satisfies AgentPlanResult;
  }

  @Post('agent')
  @HttpCode(200)
  async start(@Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<AgentStartResult> {
    const body = b ?? {};
    const goal = clean(jsonString(body.goal, 'goal')).slice(0, 200);
    const draft = body.draft;
    if (!draft || typeof draft !== 'object' || Array.isArray(draft)) throw AppError.status(400, 'draft가 필요해요.');
    const auto = readAuto(body.auto, false) as AgentAuto;
    return (await this.agent.start(user.id, goal, draft as Record<string, unknown>, auto)) satisfies AgentStartResult;
  }

  @Get(':gatheringId/agent')
  async board(@Param('gatheringId', ParseIntPipe) id: number, @CurrentUser() user: AuthUser): Promise<AgentBoard> {
    return (await this.agent.board(id, user.id)) satisfies AgentBoard;
  }

  @Post(':gatheringId/agent')
  @HttpCode(200)
  async entrust(@Param('gatheringId', ParseIntPipe) id: number, @Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<AgentBoard> {
    const body = b ?? {};
    const goal = clean(jsonString(body.goal, 'goal')).slice(0, 200) || null;
    return (await this.agent.entrust(id, user.id, goal, readAuto(body.auto, false) as AgentAuto)) satisfies AgentBoard;
  }

  @Put(':gatheringId/agent')
  async update(@Param('gatheringId', ParseIntPipe) id: number, @Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<AgentBoard> {
    const body = b ?? {};
    const status = jsonString(body.status, 'status');
    if (status != null && status !== 'ACTIVE' && status !== 'PAUSED') throw AppError.status(400, 'status는 ACTIVE 또는 PAUSED예요.');
    return (await this.agent.update(id, user.id, status as 'ACTIVE' | 'PAUSED' | null, readAuto(body.auto, true))) satisfies AgentBoard;
  }

  @Post(':gatheringId/agent/confirm')
  @HttpCode(200)
  async confirm(@Param('gatheringId', ParseIntPipe) id: number, @Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<AgentConfirmResult> {
    const body = b ?? {};
    const step = jsonString(body.step, 'step') as AgentActionStep | null;
    const action = jsonString(body.action, 'action');
    if (!step || !STEPS.includes(step)) throw AppError.status(400, `step은 ${STEPS.join('·')} 중 하나예요.`);
    if (action !== 'DO' && action !== 'SKIP') throw AppError.status(400, 'action은 DO 또는 SKIP이에요.');
    return (await this.agent.confirm(id, user.id, step, action)) satisfies AgentConfirmResult;
  }
}
