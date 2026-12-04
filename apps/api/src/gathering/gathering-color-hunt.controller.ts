import { Body, Controller, Get, Logger, Param, ParseIntPipe, Put } from '@nestjs/common';
import { AuthUser, CurrentUser, Public, isAdmin } from '../auth/auth.guard.js';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * 색 사냥 — 모임장이 그날의 색 3~5개를 내고, 참여자가 올린 사진에서 그 색을 찾는다
 * (PLANNING_outing-flow-after-login.md 시안 H). 서버는 색 목록 저장과 사진 목록만 주고,
 * 사진 색 맞추기는 웹이 캔버스로 한다(저장 없음).
 */
export const MIN_COLORS = 3;
export const MAX_COLORS = 5;
export const MAX_PHOTOS = 40;
const NAME_MAX = 12;

export interface HuntColor { hex: string; name: string }

const bad = (m: string) => AppError.status(400, m);

/** 요청 본문 `{colors:[{hex,name}]}` 읽기 — [] = 지우기. 형식이 틀리면 400 */
export function readPalette(body: Record<string, unknown> | undefined): HuntColor[] {
  const raw = body?.colors;
  if (!Array.isArray(raw)) throw bad('colors 목록이 필요합니다.');
  if (raw.length === 0) return [];
  if (raw.length < MIN_COLORS || raw.length > MAX_COLORS) throw bad(`색은 ${MIN_COLORS}~${MAX_COLORS}개를 골라 주세요.`);
  const seen = new Set<string>();
  return raw.map((c) => {
    if (!c || typeof c !== 'object') throw bad('색 형식이 올바르지 않습니다.');
    const o = c as Record<string, unknown>;
    const hex = typeof o.hex === 'string' ? o.hex.trim().toUpperCase() : '';
    if (!/^#[0-9A-F]{6}$/.test(hex)) throw bad('색은 #RRGGBB 형식이어야 합니다.');
    if (seen.has(hex)) throw bad('같은 색을 두 번 고를 수 없습니다.');
    seen.add(hex);
    const name = typeof o.name === 'string' ? o.name.replace(/<[^>]*>/g, '').trim() : '';
    if (!name) throw bad('색마다 이름을 적어 주세요.');
    if ([...name].length > NAME_MAX) throw bad(`색 이름은 ${NAME_MAX}자까지 적을 수 있습니다.`);
    return { hex, name };
  });
}

/** DB 값(JSON 문자열) → 목록. 깨졌으면 빈 목록 */
export function parsePalette(s: string | null | undefined): HuntColor[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((c) => c && typeof c.hex === 'string' && typeof c.name === 'string').map((c) => ({ hex: c.hex, name: c.name })) : [];
  } catch {
    return [];
  }
}

@Controller('api/gatherings/:gatheringId/color-hunt')
export class GatheringColorHuntController {
  private readonly log = new Logger('GatheringColorHunt');
  constructor(private readonly prisma: PrismaService) {}

  /** 공개 — 색 목록 + (진행 중·끝난 출사면) 최근 사진 40장 */
  @Public()
  @Get()
  async get(@Param('gatheringId', ParseIntPipe) id: number) {
    const g = await this.prisma.gatherings.findUnique({ where: { id: BigInt(id) }, select: { id: true, status: true, color_palette: true } });
    if (!g) throw AppError.status(404, '모임을 찾을 수 없습니다.');
    const colors = parsePalette(g.color_palette);
    let photos: { id: number; imageUrl: string; memberId: number; memberName: string }[] = [];
    if (colors.length && (g.status === 'ONGOING' || g.status === 'ENDED')) {
      const posts = await this.prisma.gathering_posts.findMany({ where: { gathering_id: g.id }, select: { id: true, member_id: true, member_name: true } });
      const byPost = new Map(posts.map((p) => [p.id.toString(), p]));
      const rows = posts.length ? await this.prisma.gathering_photos.findMany({
        where: { gathering_post_id: { in: posts.map((p) => p.id) } }, orderBy: { id: 'desc' }, take: MAX_PHOTOS,
        select: { id: true, image_url: true, gathering_post_id: true },
      }) : [];
      photos = rows.map((r) => {
        const p = byPost.get(r.gathering_post_id.toString())!;
        return { id: Number(r.id), imageUrl: r.image_url, memberId: Number(p.member_id), memberName: p.member_name };
      });
    }
    return { colors, status: g.status, photos };
  }

  /** 모임을 만든 사람·관리자 — 끝난 출사는 바꿀 수 없다 */
  @Put()
  async save(@Param('gatheringId', ParseIntPipe) id: number, @Body() body: Record<string, unknown> | undefined, @CurrentUser() user: AuthUser) {
    const g = await this.prisma.gatherings.findUnique({ where: { id: BigInt(id) }, select: { id: true, created_by: true, status: true, category: true } });
    if (!g) throw AppError.status(404, '모임을 찾을 수 없습니다.');
    if (Number(g.created_by) !== user.id && !isAdmin(user)) throw AppError.status(403, '모임을 만든 사람만 색을 정할 수 있습니다.');
    if (g.category === 'PERFORMANCE') throw bad('출사 모임에서만 색 사냥을 할 수 있습니다.');
    if (g.status === 'ENDED') throw bad('끝난 출사의 색은 바꿀 수 없습니다.');
    const colors = readPalette(body);
    await this.prisma.gatherings.update({ where: { id: g.id }, data: { color_palette: colors.length ? JSON.stringify(colors) : null } });
    this.log.log(`[GATHERING] 색 사냥 저장: id=${g.id}, colors=${colors.length}, by=${user.id}`);
    return { colors };
  }
}
