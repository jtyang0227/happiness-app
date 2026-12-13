import type { ApiRoutes, CountResponse, InquiryResponse } from '@happiness/api-contract';
import { Body, Controller, Delete, Get, HttpCode, Logger, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthUser, CurrentUser, Public, isAdmin } from '../auth/auth.guard.js';
import { htmlEscape, isBlank, javaTrim, jsonLong, jsonString } from '../common/json-body.js';
import { requiredLong } from '../common/params.js';
import { clientIp } from '../common/client-ip.js';
import { SharedLimitService } from '../common/shared-limit.service.js';
import { EmptyResponseError, RawBodyError } from '../common/raw-body-error.js';
import { localDateTime, now } from '../common/time.js';
import type { inquiries } from '../generated/prisma/client.js';
import { MailService } from '../mail/mail.service.js';
import { NotionSyncService } from '../ops/notion-sync.service.js';
import { EventBus } from '../events/event-bus.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { maskEmail } from '../member/member.mapper.js';

interface InquiryRequest {
  receiverMemberId: number | null;
  senderName: string | null;
  senderEmail: string | null;
  shootType: string | null;
  shootDate: string | null;
  budget: string | null;
  message: string | null;
  sourceSeriesId: number | null;
}

function readRequest(b: Record<string, unknown>): InquiryRequest {
  return {
    receiverMemberId: jsonLong(b.receiverMemberId, 'receiverMemberId'),
    senderName: jsonString(b.senderName, 'senderName'),
    senderEmail: jsonString(b.senderEmail, 'senderEmail'),
    shootType: jsonString(b.shootType, 'shootType'),
    shootDate: jsonString(b.shootDate, 'shootDate'),
    budget: jsonString(b.budget, 'budget'),
    message: jsonString(b.message, 'message'),
    sourceSeriesId: jsonLong(b.sourceSeriesId, 'sourceSeriesId'),
  };
}

const toResponse = (i: inquiries): InquiryResponse => ({
  id: Number(i.id),
  receiverMemberId: Number(i.receiver_member_id),
  senderName: i.sender_name,
  senderEmail: i.sender_email,
  shootType: i.shoot_type,
  shootDate: i.shoot_date,
  budget: i.budget,
  message: i.message,
  sourceSeriesId: i.source_series_id == null ? null : Number(i.source_series_id),
  sourceSeriesTitle: null,
  isRead: i.is_read,
  createdAt: localDateTime(i.created_at),
});

/** 칸 길이 = DB 열 길이(VARCHAR) — 넘으면 저장 단계에서 500이 났다. 메시지는 TEXT지만 공개 폼이라 상한을 둔다 */
export const INQUIRY_MAX = { senderName: 50, senderEmail: 100, shootType: 20, shootDate: 50, budget: 100, message: 5000 } as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** 공개 폼 남용 막기 — 같은 주소에서 10분에 5번, 작가 한 명에게 가는 알림 메일은 하루 20통(문의는 계속 저장) */
const IP_LIMIT = 5;
const IP_WINDOW_SECONDS = 600;
const MAIL_PER_ARTIST_DAY = 20;

/** 공개 입력 검사 — 앞뒤 공백을 뗀 값으로 필수·길이·이메일 형식(400 + 사유) */
export function inquiryProblem(r: InquiryRequest): string | null {
  if (isBlank(r.senderName)) return '보내는 분 이름을 입력해주세요.';
  if (isBlank(r.senderEmail)) return '이메일을 입력해주세요.';
  if (isBlank(r.message)) return '메시지를 입력해주세요.';
  if (r.receiverMemberId == null) return 'receiverMemberId는 필수입니다.';
  if (!EMAIL_RE.test(javaTrim(r.senderEmail!))) return '이메일 형식이 올바르지 않습니다.';
  const labels: Record<keyof typeof INQUIRY_MAX, string> = { senderName: '이름', senderEmail: '이메일', shootType: '촬영 종류', shootDate: '희망 날짜', budget: '예산', message: '메시지' };
  for (const k of Object.keys(INQUIRY_MAX) as (keyof typeof INQUIRY_MAX)[]) {
    const v = r[k];
    if (v != null && javaTrim(v).length > INQUIRY_MAX[k]) return `${labels[k]}은(는) ${INQUIRY_MAX[k]}자까지 입력할 수 있어요.`;
  }
  return null;
}

/** Spring InquiryEmailService.buildHtml — 공개 입력이라 모든 값을 이스케이프 */
export function buildInquiryHtml(r: InquiryRequest): string {
  const esc = (v: string | null) => (v == null ? '' : htmlEscape(v));
  const orDash = (v: string | null) => (v != null ? esc(v) : '—');
  return `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f9f9f9;border-radius:12px;">
  <h2 style="color:#5b6ef5;">✦ 새 촬영 문의</h2>
  <table style="width:100%;border-collapse:collapse;">
    <tr><td style="padding:8px 0;color:#666;width:100px;">보내는 분</td><td style="padding:8px 0;font-weight:700;">${esc(r.senderName)}</td></tr>
    <tr><td style="padding:8px 0;color:#666;">이메일</td><td style="padding:8px 0;">${esc(r.senderEmail)}</td></tr>
    <tr><td style="padding:8px 0;color:#666;">촬영 종류</td><td style="padding:8px 0;">${orDash(r.shootType)}</td></tr>
    <tr><td style="padding:8px 0;color:#666;">희망 날짜</td><td style="padding:8px 0;">${orDash(r.shootDate)}</td></tr>
    <tr><td style="padding:8px 0;color:#666;">예산</td><td style="padding:8px 0;">${orDash(r.budget)}</td></tr>
  </table>
  <div style="margin-top:16px;padding:16px;background:#fff;border-radius:8px;border-left:3px solid #5b6ef5;">
    <p style="color:#333;line-height:1.7;margin:0;">${esc(r.message).replaceAll('\n', '<br>')}</p>
  </div>
  <p style="color:#999;font-size:12px;margin-top:16px;">Happiness 포트폴리오 갤러리에서 발송된 문의입니다.</p>
</div>
`;
}

/** Spring InquiryController — 등록은 공개, 수신함·읽음·삭제는 수신자 본인·관리자 */
@Controller('api/inquiry')
export class InquiryController {
  private readonly log = new Logger('InquiryController');
  constructor(
    private readonly prisma: PrismaService, private readonly mail: MailService, private readonly notion: NotionSyncService,
    private readonly events: EventBus, private readonly limits: SharedLimitService,
  ) {}

  @Public()
  @Post()
  @HttpCode(201)
  async create(@Body() body: Record<string, unknown> | undefined, @Req() http: Request) {
    const req = readRequest(body ?? {});
    const problem = inquiryProblem(req);
    if (problem) throw new RawBodyError(400, { message: problem });
    if (!(await this.limits.allow(`inquiry:${clientIp(http)}`, IP_LIMIT, IP_WINDOW_SECONDS))) {
      throw new RawBodyError(429, { message: '문의를 너무 자주 보냈어요. 10분 뒤에 다시 보내 주세요.' });
    }
    const receiver = BigInt(req.receiverMemberId!);
    const artist = await this.prisma.members.findUnique({ where: { id: receiver }, select: { email: true } });
    if (!artist) throw new RawBodyError(404, { message: '문의를 받을 작가를 찾을 수 없어요.' });

    // 출처 작업은 수신 작가의 시리즈일 때만 기록 — 아니면 조용히 버린다
    let sourceSeriesId: bigint | null = null;
    if (req.sourceSeriesId != null) {
      const s = await this.prisma.series.findUnique({ where: { id: BigInt(req.sourceSeriesId) }, select: { member_id: true } });
      if (s?.member_id === receiver) sourceSeriesId = BigInt(req.sourceSeriesId);
    }
    const saved = await this.prisma.inquiries.create({ data: {
      receiver_member_id: receiver,
      sender_name: javaTrim(req.senderName!),
      sender_email: javaTrim(req.senderEmail!),
      shoot_type: req.shootType == null ? null : javaTrim(req.shootType),
      shoot_date: req.shootDate == null ? null : javaTrim(req.shootDate),
      budget: req.budget == null ? null : javaTrim(req.budget),
      message: javaTrim(req.message!),
      source_series_id: sourceSeriesId,
      is_read: false,
      created_at: now(),
    } });

    // 분석 KPI "문의" — 실패해도 문의 접수는 막지 않는다
    try {
      await this.prisma.analytics_events.create({ data: {
        event_type: 'INQUIRY_SENT', target_type: sourceSeriesId != null ? 'SERIES' : 'PORTFOLIO', target_id: sourceSeriesId,
        member_id: receiver, created_at: now(),
      } });
    } catch (e) {
      this.log.warn(`[Analytics] INQUIRY_SENT 기록 실패 (문의는 저장됨): ${(e as Error).message}`);
    }

    this.notion.inquiryCreated(saved);
    this.events.emit(receiver, { event: 'badge', data: { kind: 'inquiry' } });

    // 알림 메일은 작가당 하루 20통까지 — 넘으면 문의는 저장하고 메일만 건너뛴다(공유 메일 한도 보호)
    if (await this.limits.allow(`inquiry-mail:${receiver}:${new Date().toISOString().slice(0, 10)}`, MAIL_PER_ARTIST_DAY, 25 * 60 * 60)) {
      await this.notify(artist.email, req);
    } else {
      this.log.warn(`[Inquiry] 작가 ${receiver}의 오늘 알림 메일 상한(${MAIL_PER_ARTIST_DAY}통) — 문의만 저장`);
    }
    return { message: '문의가 성공적으로 접수되었습니다.', id: Number(saved.id) } satisfies ApiRoutes['POST /inquiry']['res'];
  }

  private async notify(artistEmail: string | null, req: InquiryRequest) {
    if (!process.env.MAIL_HOST || isBlank(artistEmail)) {
      this.log.log('Mail not configured or artist email not set — inquiry saved to DB only.');
      return;
    }
    const subject = `[Happiness] 새 문의가 도착했습니다 — ${String(req.senderName).replace(/[\r\n]+/g, ' ')}`;
    if (await this.mail.send(artistEmail!, subject, buildInquiryHtml(req), 'Inquiry')) {
      this.log.log(`Inquiry notification sent to ${maskEmail(artistEmail)}`);
    }
  }

  @Get('inbox')
  async inbox(@Query('memberId') memberId: string | undefined, @CurrentUser() user: AuthUser) {
    const id = requiredLong(memberId, 'memberId');
    if (id !== user.id && !isAdmin(user)) throw new EmptyResponseError(403);
    const rows = await this.prisma.inquiries.findMany({ where: { receiver_member_id: BigInt(id) }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }] });
    const list = rows.map(toResponse);
    const ids = [...new Set(rows.flatMap((r) => (r.source_series_id == null ? [] : [r.source_series_id])))];
    if (ids.length) {
      const titles = new Map((await this.prisma.series.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((s) => [Number(s.id), s.title]));
      for (const r of list) if (r.sourceSeriesId != null) r.sourceSeriesTitle = titles.get(r.sourceSeriesId) ?? null;
    }
    return list;
  }

  @Get('inbox/unread-count')
  async unreadCount(@Query('memberId') memberId: string | undefined, @CurrentUser() user: AuthUser) {
    const id = requiredLong(memberId, 'memberId');
    if (id !== user.id && !isAdmin(user)) throw new EmptyResponseError(403);
    return { count: await this.prisma.inquiries.count({ where: { receiver_member_id: BigInt(id), is_read: false } }) } satisfies CountResponse;
  }

  @Put(':id/read')
  async markRead(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    const i = await this.prisma.inquiries.findUnique({ where: { id: BigInt(id) } });
    if (!i) throw new EmptyResponseError(404);
    if (Number(i.receiver_member_id) !== user.id && !isAdmin(user)) throw new EmptyResponseError(403);
    if (!i.is_read) {
      await this.prisma.inquiries.update({ where: { id: i.id }, data: { is_read: true } });
      this.events.emit(i.receiver_member_id, { event: 'badge', data: { kind: 'inquiry' } });
    }
    return { message: '읽음 처리되었습니다.' } satisfies ApiRoutes['PUT /inquiry/{id}/read']['res'];
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    const i = await this.prisma.inquiries.findUnique({ where: { id: BigInt(id) } });
    if (!i) throw new EmptyResponseError(404);
    if (Number(i.receiver_member_id) !== user.id && !isAdmin(user)) throw new EmptyResponseError(403);
    await this.prisma.inquiries.delete({ where: { id: i.id } });
    if (!i.is_read) this.events.emit(i.receiver_member_id, { event: 'badge', data: { kind: 'inquiry' } });
  }
}
