import { Controller, Get, Logger, Query } from '@nestjs/common';
import { ok } from '../common/api-response.js';
import { localDate, localDateTime, now } from '../common/time.js';
import { maskEmail, maskTel } from '../member/member.mapper.js';
import { AuthUser, CurrentUser, Roles } from '../auth/auth.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminOpsBooking, AdminOpsGathering, AdminOpsInquiry, AdminOpsStats } from '@happiness/api-contract';

/**
 * 앱 웹 /admin(같은 API·같은 DB)용 운영 조회. 별도 어드민 API(admin-main)를 띄우지 않고 쓰는 최소 기능.
 * 고객 연락처는 가려서 보낸다(개인정보 — 원문 열람 기능은 두지 않는다).
 */
@Controller('api/admin/ops')
@Roles('WM', 'SA')
export class AdminOpsController {
  private readonly log = new Logger('AdminOps');

  constructor(private readonly prisma: PrismaService) {}

  @Get('stats')
  async stats() {
    const weekAgo = new Date(now().getTime() - 7 * 24 * 3600 * 1000);
    const [members, newMembers, suspended, photos, newPhotos, inquiries, unreadInquiries, bookings, requestedBookings, gatherings, recruiting, pendingReports] = await Promise.all([
      this.prisma.members.count(),
      this.prisma.members.count({ where: { created_at: { gte: weekAgo } } }),
      this.prisma.members.count({ where: { status: 'SUSPENDED' } }),
      this.prisma.photos.count(),
      this.prisma.photos.count({ where: { created_at: { gte: weekAgo } } }),
      this.prisma.inquiries.count(),
      this.prisma.inquiries.count({ where: { is_read: false } }),
      this.prisma.bookings.count(),
      this.prisma.bookings.count({ where: { status: 'REQUESTED' } }),
      this.prisma.gatherings.count(),
      this.prisma.gatherings.count({ where: { status: 'RECRUITING' } }),
      this.prisma.reports.count({ where: { status: 'PENDING' } }),
    ]);
    return ok({ members, newMembers, suspended, photos, newPhotos, inquiries, unreadInquiries, bookings, requestedBookings, gatherings, recruiting, pendingReports } satisfies AdminOpsStats);
  }

  @Get('inquiries')
  async inquiries(@Query('page') page?: string, @Query('size') size?: string, @CurrentUser() user?: AuthUser) {
    const { skip, take, p, s } = paging(page, size);
    const [total, rows] = await Promise.all([
      this.prisma.inquiries.count(),
      this.prisma.inquiries.findMany({ orderBy: { created_at: 'desc' }, skip, take }),
    ]);
    const names = await this.memberNames(rows.map((r) => r.receiver_member_id));
    this.log.log(`[ADMIN] inquiries viewed page=${p} by memberId=${user?.id}`);
    return ok({
      content: rows.map((r) => ({
        id: Number(r.id),
        receiverMemberId: Number(r.receiver_member_id),
        receiverName: names.get(Number(r.receiver_member_id)) ?? null,
        senderName: r.sender_name,
        senderEmail: maskEmail(r.sender_email),
        shootType: r.shoot_type,
        shootDate: r.shoot_date,
        budget: r.budget,
        message: r.message,
        isRead: r.is_read,
        createdAt: localDateTime(r.created_at),
      }) satisfies AdminOpsInquiry),
      page: p, size: s, total,
    });
  }

  @Get('bookings')
  async bookings(@Query('status') status?: string, @Query('page') page?: string, @Query('size') size?: string, @CurrentUser() user?: AuthUser) {
    const { skip, take, p, s } = paging(page, size);
    const where = status ? { status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.bookings.count({ where }),
      this.prisma.bookings.findMany({ where, orderBy: { created_at: 'desc' }, skip, take }),
    ]);
    const names = await this.memberNames(rows.map((r) => r.member_id));
    this.log.log(`[ADMIN] bookings viewed page=${p} by memberId=${user?.id}`);
    return ok({
      content: rows.map((r) => ({
        id: Number(r.id),
        memberId: Number(r.member_id),
        photographerName: names.get(Number(r.member_id)) ?? null,
        clientName: r.client_name,
        clientPhone: maskTel(r.client_phone),
        clientEmail: maskEmail(r.client_email),
        shootDate: localDate(r.shoot_date),
        shootTime: r.shoot_time,
        shootType: r.shoot_type,
        status: r.status,
        createdAt: localDateTime(r.created_at),
      }) satisfies AdminOpsBooking),
      page: p, size: s, total,
    });
  }

  @Get('gatherings')
  async gatherings(@Query('status') status?: string, @Query('page') page?: string, @Query('size') size?: string) {
    const { skip, take, p, s } = paging(page, size);
    const where = status ? { status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.gatherings.count({ where }),
      this.prisma.gatherings.findMany({ where, orderBy: { start_date_time: 'desc' }, skip, take }),
    ]);
    const ids = rows.map((r) => r.id);
    const [names, counts] = await Promise.all([
      this.memberNames(rows.map((r) => r.created_by)),
      ids.length
        ? this.prisma.gathering_participants.groupBy({ by: ['gathering_id'], where: { gathering_id: { in: ids }, status: 'PARTICIPATING' }, _count: { _all: true } })
        : Promise.resolve([] as { gathering_id: bigint; _count: { _all: number } }[]),
    ]);
    const countMap = new Map(counts.map((c) => [Number(c.gathering_id), c._count._all]));
    return ok({
      content: rows.map((r) => ({
        id: Number(r.id),
        title: r.title,
        category: r.category,
        location: r.location,
        status: r.status,
        startDateTime: localDateTime(r.start_date_time),
        maxParticipants: r.max_participants,
        participantCount: countMap.get(Number(r.id)) ?? 0,
        createdBy: Number(r.created_by),
        creatorName: names.get(Number(r.created_by)) ?? null,
        createdAt: localDateTime(r.created_at),
      }) satisfies AdminOpsGathering),
      page: p, size: s, total,
    });
  }

  private async memberNames(ids: bigint[]): Promise<Map<number, string>> {
    const uniq = [...new Set(ids.map(Number))];
    if (!uniq.length) return new Map();
    const rows = await this.prisma.members.findMany({ where: { id: { in: uniq.map(BigInt) } }, select: { id: true, name: true } });
    return new Map(rows.map((m) => [Number(m.id), m.name]));
  }
}

function paging(page?: string, size?: string) {
  const p = Math.max(0, Number.parseInt(page ?? '0', 10) || 0);
  const s = Math.min(100, Math.max(1, Number.parseInt(size ?? '20', 10) || 20));
  return { skip: p * s, take: s, p, s };
}
