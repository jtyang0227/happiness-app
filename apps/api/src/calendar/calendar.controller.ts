import { Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { AppError } from '../common/app-error.js';
import { buildIcs } from '../common/ics.js';
import { CalendarFeedService } from './calendar-feed.service.js';
import { CalendarService } from './calendar.service.js';

function sendIcs(res: Response, filename: string, body: string, inline = false) {
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(body);
}

/** 일정 관리 + 캘린더에 추가(.ics) — 새 API에만 있는 경로. PLANNING_schedule-calendar-sync.md */
@Controller('api/calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService, private readonly feeds: CalendarFeedService) {}

  /** 구독 주소의 기준 — PUBLIC_API_URL(예: https://api.happiness.io.kr)이 없으면 요청 주소 */
  private feedUrl(req: Request, token: string) {
    const base = process.env.PUBLIC_API_URL?.replace(/\/+$/, '')
      || `${String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0].trim()}://${req.get('host')}`;
    const url = `${base}/api/calendar/feed/${token}.ics`;
    return { url, webcalUrl: url.replace(/^https?:/, 'webcal:') };
  }

  // ── 구독 주소(자동 동기화) ──────────────────────────────
  @Get('feed')
  feedStatus(@CurrentUser() user: AuthUser) {
    return this.feeds.status(user.id);
  }

  /** 만들기·다시 만들기 — 이전 주소는 바로 끊긴다. 주소 원문은 이 응답에서만 보인다 */
  @Post('feed')
  async issueFeed(@CurrentUser() user: AuthUser, @Req() req: Request) {
    const { token, createdAt } = await this.feeds.issue(user.id);
    return { ...this.feedUrl(req, token), createdAt };
  }

  @Delete('feed')
  @HttpCode(204)
  async revokeFeed(@CurrentUser() user: AuthUser) {
    await this.feeds.revoke(user.id);
  }

  /** 캘린더 앱이 가져가는 피드 — 로그인 없이 비밀 주소로. 틀린 주소는 404 */
  @Public()
  @Get('feed/:file')
  async feed(@Param('file') file: string, @Res() res: Response) {
    const m = /^(.+)\.ics$/.exec(file);
    const memberId = m ? await this.feeds.memberOf(m[1]) : null;
    if (memberId == null) throw AppError.status(404, '구독 주소가 없거나 끊겼습니다.');
    const events = await this.calendar.myEvents(memberId, this.calendar.parseFrom(undefined));
    sendIcs(res, 'happiness-schedule.ics', buildIcs(events.map((e) => this.calendar.toIcs(e)), 'Happiness 일정', new Date(), 1), true);
  }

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
