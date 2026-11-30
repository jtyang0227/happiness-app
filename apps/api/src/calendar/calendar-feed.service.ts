import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { localDateTime, now } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';

const HOUR = 3600000;
const hash = (raw: string) => createHash('sha256').update(raw).digest('hex');

/**
 * 캘린더 구독 주소(webcal) — 회원당 1개. 원문 토큰은 발급 응답에만 있고 DB엔 SHA-256 해시만(비밀번호 재설정 토큰과 같은 방식).
 * 다시 만들면 이전 주소는 바로 끊긴다. PLANNING_schedule-calendar-sync.md
 */
@Injectable()
export class CalendarFeedService {
  private readonly log = new Logger('CalendarFeed');
  constructor(private readonly prisma: PrismaService) {}

  async status(memberId: number) {
    const t = await this.prisma.calendar_feed_tokens.findUnique({ where: { member_id: BigInt(memberId) } });
    return { active: !!t, createdAt: localDateTime(t?.created_at), lastUsedAt: localDateTime(t?.last_used_at) };
  }

  /** 새로 만들기(있으면 교체) — 원문 토큰 반환 */
  async issue(memberId: number) {
    const raw = randomBytes(32).toString('base64url');
    const created = now();
    await this.prisma.calendar_feed_tokens.upsert({
      where: { member_id: BigInt(memberId) },
      create: { member_id: BigInt(memberId), token_hash: hash(raw), created_at: created },
      update: { token_hash: hash(raw), created_at: created, last_used_at: null },
    });
    this.log.log(`[CALENDAR_FEED] 구독 주소 발급: memberId=${memberId}`);
    return { token: raw, createdAt: localDateTime(created) };
  }

  async revoke(memberId: number) {
    await this.prisma.calendar_feed_tokens.deleteMany({ where: { member_id: BigInt(memberId) } });
    this.log.log(`[CALENDAR_FEED] 구독 주소 끊기: memberId=${memberId}`);
  }

  /** 토큰 → 회원 id(없거나 탈퇴한 회원이면 null). 사용 시각은 1시간에 한 번만 기록 */
  async memberOf(raw: string): Promise<number | null> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(raw)) return null;
    const t = await this.prisma.calendar_feed_tokens.findUnique({ where: { token_hash: hash(raw) } });
    if (!t) return null;
    const member = await this.prisma.members.findUnique({ where: { id: t.member_id }, select: { id: true } });
    if (!member) return null;
    if (!t.last_used_at || now().getTime() - t.last_used_at.getTime() > HOUR) {
      await this.prisma.calendar_feed_tokens.update({ where: { id: t.id }, data: { last_used_at: now() } }).catch(() => undefined);
    }
    return Number(t.member_id);
  }
}
