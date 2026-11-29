import { Controller, Get, Param, ParseIntPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { AppError } from '../common/app-error.js';
import { buildIcs } from '../common/ics.js';
import { CalendarService } from './calendar.service.js';

function sendIcs(res: Response, filename: string, body: string) {
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(body);
}

/** 일정 관리 + 캘린더에 추가(.ics) — 새 API에만 있는 경로. PLANNING_schedule-calendar-sync.md */
@Controller('api/calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get('my')
  async my(@Query('from') from: string | undefined, @CurrentUser() user: AuthUser) {
    const events = await this.calendar.myEvents(user.id, this.calendar.parseFrom(from));
    return events.map((e) => this.calendar.toJson(e));
  }

  @Get('my.ics')
  async myIcs(@Query('from') from: string | undefined, @CurrentUser() user: AuthUser, @Res() res: Response) {
    const events = await this.calendar.myEvents(user.id, this.calendar.parseFrom(from));
    sendIcs(res, 'happiness-schedule.ics', buildIcs(events.map((e) => this.calendar.toIcs(e))));
  }

  /** 일정 하나 — 출사는 비로그인도(모임 상세가 공개), 예약·약속은 본인만 */
  @Public()
  @Get('event/:type/:file')
  async one(@Param('type') type: string, @Param('file') file: string, @CurrentUser() user: AuthUser | undefined, @Res() res: Response) {
    const m = /^(\d{1,18})\.ics$/.exec(file);
    if (!m) throw AppError.status(404, '일정을 찾을 수 없습니다.');
    const e = await this.calendar.oneEvent(type, Number(m[1]), user?.id ?? null);
    sendIcs(res, `happiness-${e.id}.ics`, buildIcs([this.calendar.toIcs(e)], e.title));
  }
}
