import type { HelperAskResult, HelperNudgePreview, HelperNudgeResult, HelperShareResult, HelperSignals } from '@happiness/api-contract';
import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { AppError } from '../common/app-error.js';
import { jsonString } from '../common/json-body.js';
import { GatheringAgentService } from './gathering-agent.service.js';
import { GatheringHelperService } from './gathering-helper.service.js';

/** 모임 속 도우미 "해피" — PLANNING_gathering-helper.md. 모두 로그인 필요. */
@Controller('api/gatherings/:gatheringId/helper')
export class GatheringHelperController {
  constructor(private readonly helper: GatheringHelperService, private readonly agent: GatheringAgentService) {}

  @Get('nudge')
  async nudgePreview(@Param('gatheringId', ParseIntPipe) id: number, @CurrentUser() user: AuthUser): Promise<HelperNudgePreview> {
    return (await this.helper.nudgePreview(id, user.id)) satisfies HelperNudgePreview;
  }

  @Post('nudge')
  @HttpCode(200)
  async nudgeSend(@Param('gatheringId', ParseIntPipe) id: number, @CurrentUser() user: AuthUser): Promise<HelperNudgeResult> {
    return (await this.helper.nudgeSend(id, user.id)) satisfies HelperNudgeResult;
  }

  @Get('signals')
  async signals(@Param('gatheringId', ParseIntPipe) id: number, @CurrentUser() user: AuthUser): Promise<HelperSignals> {
    return (await this.helper.signals(id, user.id)) satisfies HelperSignals;
  }

  @Post('signal')
  @HttpCode(200)
  async signal(@Param('gatheringId', ParseIntPipe) id: number, @Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<HelperSignals> {
    const kind = jsonString((b ?? {}).kind, 'kind');
    if (kind !== 'LATE' && kind !== 'NEXT') throw AppError.status(400, 'kind는 LATE 또는 NEXT예요.');
    return (await this.helper.signal(id, user.id, kind)) satisfies HelperSignals;
  }

  @Post('ask')
  @HttpCode(200)
  async ask(@Param('gatheringId', ParseIntPipe) id: number, @Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<HelperAskResult> {
    const question = (jsonString((b ?? {}).question, 'question') ?? '').replace(/<[^>]*>/g, '').trim();
    if (question.length < 2 || question.length > 200) throw AppError.status(400, '질문은 2~200자로 적어 주세요.');
    const r = await this.helper.ask(id, user.id, question);
    // 해피가 몰랐고 해피에게 맡긴 모임이면 모임장에게 넘긴다(묻는 사람 이름은 남기지 않음)
    if (r.source === 'NONE' && (await this.agent.forwardQuestion(id, user.id, question))) {
      return { answer: '해피가 아직 몰라서 모임장에게 질문을 넘겼어요. 답이 정해지면 모임 정보에 적혀요.', source: 'NONE', forwarded: true } satisfies HelperAskResult;
    }
    return r satisfies HelperAskResult;
  }

  @Post('share')
  @HttpCode(200)
  async share(@Param('gatheringId', ParseIntPipe) id: number, @Body() b: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser): Promise<HelperShareResult> {
    const body = b ?? {};
    const kind = jsonString(body.kind, 'kind');
    if (kind != null && !['RECRUIT', 'INFO', 'LIVE', 'WRAP'].includes(kind)) throw AppError.status(400, 'kind는 RECRUIT·INFO·LIVE·WRAP 중 하나예요.');
    if (body.polish != null && typeof body.polish !== 'boolean') throw AppError.status(400, 'polish는 true 또는 false예요.');
    return (await this.helper.share(id, user.id, (kind as 'RECRUIT' | 'INFO' | 'LIVE' | 'WRAP' | null) ?? null, body.polish === true)) satisfies HelperShareResult;
  }
}
