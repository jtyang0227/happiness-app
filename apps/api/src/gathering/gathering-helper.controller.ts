import type { HelperAskResult, HelperNudgePreview, HelperNudgeResult, HelperSignals } from '@happiness/api-contract';
import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { AppError } from '../common/app-error.js';
import { jsonString } from '../common/json-body.js';
import { GatheringHelperService } from './gathering-helper.service.js';

/** 모임 속 도우미 "해피" — PLANNING_gathering-helper.md. 모두 로그인 필요. */
@Controller('api/gatherings/:gatheringId/helper')
export class GatheringHelperController {
  constructor(private readonly helper: GatheringHelperService) {}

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
    return (await this.helper.ask(id, user.id, question)) satisfies HelperAskResult;
  }
}
