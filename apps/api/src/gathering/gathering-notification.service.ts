import { Injectable, Logger } from '@nestjs/common';
import type { GatheringNotification } from '@happiness/api-contract';
import { AppError } from '../common/app-error.js';
import { pageRequest, springPage } from '../common/page.js';
import { localDateTime, now } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EventBus } from '../events/event-bus.service.js';

/** Spring GatheringNotificationService — polling 배지용 인앱 알림 */
@Injectable()
export class GatheringNotificationService {
  private readonly log = new Logger('GatheringNotificationService');
  constructor(private readonly prisma: PrismaService, private readonly events: EventBus) {}

  async notify(memberId: bigint | number, gatheringId: bigint | number, type: string, message: string, relatedPostId: bigint | number | null = null) {
    await this.prisma.gathering_notifications.create({ data: {
      member_id: BigInt(memberId), gathering_id: BigInt(gatheringId), type, message,
      related_post_id: relatedPostId == null ? null : BigInt(relatedPostId), is_read: false, created_at: now(),
    } });
    this.events.emit(memberId, { event: 'badge', data: { kind: 'gathering' } });
  }

  /** 호출자 트랜잭션에 영향 없게 실패는 로그만 */
  async notifySafe(memberId: bigint | number, gatheringId: bigint | number, type: string, message: string, relatedPostId: bigint | number | null = null) {
    try {
      await this.notify(memberId, gatheringId, type, message, relatedPostId);
    } catch (e) {
      this.log.error(`[GATHERING_NOTIFICATION] ${type} 알림 실패: gatheringId=${gatheringId}, memberId=${memberId}: ${(e as Error).message}`);
    }
  }

  /**
   * 여러 명에게 같은 알림 — 한 번의 INSERT로 쓴다(사람 수만큼 DB를 오가던 것을 1번으로).
   * 실패하면 한 명씩 다시 써서, 예전처럼 한 사람의 실패가 다른 사람 알림을 막지 않는다.
   */
  async notifyManySafe(memberIds: Iterable<bigint | number>, gatheringId: bigint | number, type: string, message: string, relatedPostId: bigint | number | null = null) {
    const ids = [...memberIds];
    if (!ids.length) return;
    if (ids.length === 1) return this.notifySafe(ids[0], gatheringId, type, message, relatedPostId);
    const at = now();
    const related = relatedPostId == null ? null : BigInt(relatedPostId);
    const rows = ids.map((m) => ({
      member_id: BigInt(m), gathering_id: BigInt(gatheringId), type, message, related_post_id: related, is_read: false, created_at: at,
    }));
    try {
      // PostgreSQL 바인드 변수 상한(65535)을 넘지 않게 1000줄씩
      await this.prisma.$transaction(async (tx) => {
        for (let i = 0; i < rows.length; i += 1000) await tx.gathering_notifications.createMany({ data: rows.slice(i, i + 1000) });
      });
    } catch (e) {
      this.log.warn(`[GATHERING_NOTIFICATION] ${type} 한 번에 쓰기 실패, 한 명씩 다시: gatheringId=${gatheringId}, ${ids.length}명: ${(e as Error).message}`);
      for (const m of ids) await this.notifySafe(m, gatheringId, type, message, relatedPostId);
      return;
    }
    for (const m of ids) this.events.emit(m, { event: 'badge', data: { kind: 'gathering' } });
  }

  async list(memberId: number, page: number, size: number) {
    const p = pageRequest(page, Math.min(size, 50));
    // 해피에게 맡긴 일(AGENT_JOB)은 알림이 아니라 상태 저장용 행이라 목록에서 뺀다(늘 읽음이라 배지 수에도 안 든다)
    const where = { member_id: BigInt(memberId), type: { not: 'AGENT_JOB' } };
    const [rows, total] = await Promise.all([
      this.prisma.gathering_notifications.findMany({ where, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], skip: p.skip, take: p.take }),
      this.prisma.gathering_notifications.count({ where }),
    ]);
    // Lombok boolean isRead + @Getter → JSON 키 read
    const content = rows.map((n) => ({
      id: Number(n.id), gatheringId: Number(n.gathering_id), type: n.type, message: n.message,
      relatedPostId: n.related_post_id == null ? null : Number(n.related_post_id), read: n.is_read, createdAt: localDateTime(n.created_at),
    }) satisfies GatheringNotification);
    return springPage(content, p.page, p.size, total);
  }

  unreadCount(memberId: number) {
    return this.prisma.gathering_notifications.count({ where: { member_id: BigInt(memberId), is_read: false } });
  }

  async markRead(id: number, memberId: number) {
    const n = await this.prisma.gathering_notifications.findUnique({ where: { id: BigInt(id) } });
    if (!n) throw AppError.status(404, '알림을 찾을 수 없습니다.');
    if (Number(n.member_id) !== memberId) throw AppError.status(403, '본인의 알림만 읽음 처리할 수 있습니다.');
    if (!n.is_read) {
      await this.prisma.gathering_notifications.update({ where: { id: n.id }, data: { is_read: true } });
      this.events.emit(memberId, { event: 'badge', data: { kind: 'gathering' } });
    }
  }

  async markAllRead(memberId: number) {
    const r = await this.prisma.gathering_notifications.updateMany({ where: { member_id: BigInt(memberId), is_read: false }, data: { is_read: true } });
    if (r.count) this.events.emit(memberId, { event: 'badge', data: { kind: 'gathering' } });
  }
}
