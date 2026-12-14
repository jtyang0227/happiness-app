import { Body, Controller, Delete, Get, HttpCode, Logger, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { AvailabilityResponse } from '@happiness/api-contract';
import { ok } from '../common/api-response.js';
import { header } from '../common/xss-query.middleware.js';
import { clientIp } from '../common/client-ip.js';
import { AppError } from '../common/app-error.js';
import { SharedLimitService } from '../common/shared-limit.service.js';
import { MemberService, ProfileUpdateRequest, SignUpRequest } from '../member/member.service.js';
import { maskedContact, withoutContact } from '../member/member.mapper.js';
import { AuthUser, CurrentUser, Public, Roles, isAdmin } from './auth.guard.js';
import { AuthService, resolveDevice } from './auth.service.js';
import { TokenStore } from './token-store.js';

/** 공개 계정 경로의 주소당 상한 — 대량 가입·가입 여부 훑기·여러 계정 돌려 막기(계정별 5회 잠금은 그대로) */
const SIGNUP_PER_HOUR = 20; // 같은 와이파이(출사 현장)에서 여럿이 가입해도 막히지 않게
const CHECK_PER_10_MIN = 60;
const LOGIN_PER_10_MIN = 30;

/**
 * `/api/auth/**` (Spring AuthController). 아직 없는 것(OAuth, 탈퇴 DELETE member/{id})은
 * 레거시 프록시로 Spring이 처리한다. 계정 찾기는 AccountRecoveryController.
 */
@Controller('api/auth')
export class AuthController {
  private readonly log = new Logger('AdminMember');

  constructor(
    private readonly members: MemberService, private readonly auth: AuthService, private readonly tokens: TokenStore,
    private readonly limits: SharedLimitService,
  ) {}

  private async perIp(req: Request, kind: string, limit: number, windowSeconds: number, message: string) {
    if (!(await this.limits.allow(`${kind}-ip:${clientIp(req)}`, limit, windowSeconds))) throw AppError.status(429, message);
  }

  @Public()
  @Post('signup')
  @HttpCode(201)
  async signup(@Body() body: SignUpRequest, @Req() req: Request) {
    await this.perIp(req, 'signup', SIGNUP_PER_HOUR, 3600, '가입 시도가 너무 많아요. 한 시간 뒤에 다시 시도해주세요.');
    return ok(await this.members.signUp(body ?? {}));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { email: string; password: string; deviceId?: string } | undefined, @Req() req: Request) {
    if (typeof body?.email !== 'string' || !body.email.trim()) throw AppError.of('INVALID_INPUT', '이메일을 입력해주세요.');
    if (body.password != null && typeof body.password !== 'string') throw AppError.of('INVALID_INPUT');
    await this.perIp(req, 'login', LOGIN_PER_10_MIN, 600, '로그인 시도가 너무 많습니다. 10분 뒤에 다시 시도해주세요.');
    return ok(await this.auth.login(body, clientIp(req), header(req, 'x-device-id')));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() body: { refreshToken?: string; deviceId?: string }, @Req() req: Request) {
    return ok(await this.auth.refresh(body ?? {}, header(req, 'x-device-id')));
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Body() body: { deviceId?: string; allDevices?: boolean } | undefined, @Req() req: Request) {
    const authz = req.header('authorization');
    await this.auth.logout(authz?.startsWith('Bearer ') ? authz.slice(7) : null, body ?? {}, header(req, 'x-device-id'));
    return ok();
  }

  @Public()
  @Get('check-email')
  async checkEmail(@Query('email') email: string, @Req() req: Request) {
    await this.perIp(req, 'check', CHECK_PER_10_MIN, 600, '확인 요청이 너무 많아요. 잠시 후 다시 시도해주세요.');
    return ok({ available: await this.members.isEmailAvailable(email ?? '') } satisfies AvailabilityResponse);
  }

  @Public()
  @Get('check-profile-name')
  async checkProfileName(@Query('name') name: string, @Req() req: Request) {
    await this.perIp(req, 'check', CHECK_PER_10_MIN, 600, '확인 요청이 너무 많아요. 잠시 후 다시 시도해주세요.');
    return ok({ available: await this.members.isProfileNameAvailable(name ?? '') } satisfies AvailabilityResponse);
  }

  @Get('member/:id')
  async getMember(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    const m = await this.members.getMember(id);
    return ok(user.id === id || isAdmin(user) ? m : withoutContact(m));
  }

  @Put('member/:id/profile')
  async updateProfile(@Param('id', ParseIntPipe) id: number, @Body() body: ProfileUpdateRequest, @CurrentUser() user: AuthUser) {
    verifySelfOrAdmin(user, id);
    return ok(await this.members.updateProfile(id, body ?? {}));
  }

  /** Spring처럼 인증만 확인 — 남의 통계도 조회 가능 */
  @Get('member/:id/stats')
  async stats(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    const s = await this.members.getStats(id);
    // 받은 문의 수는 작가 본인(또는 관리자)만 — 남에게는 null
    if (user.id !== id && !isAdmin(user)) return ok({ ...s, inquiryCount: null, unreadInquiryCount: null });
    return ok(s);
  }

  @Put('member/:id/password')
  async changePassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { currentPassword?: string; newPassword?: string },
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    verifySelfOrAdmin(user, id);
    await this.members.changePassword(id, body?.currentPassword, body?.newPassword);
    // 다른 기기 로그아웃(2026-12-13) — 비밀번호를 바꾼 이유가 유출일 수 있다. 본인이면 지금 기기만 남기고, 관리자가 바꿨으면 전부.
    // refresh token을 지우고, 이미 나간 access token도 바로 거절한다(지금 요청의 토큰만 예외)
    if (user.id === id) {
      await this.tokens.deleteOtherRefresh(id, resolveDevice(undefined, header(req, 'x-device-id')));
      await this.tokens.revokeAccessBefore(id, user.jti);
    } else {
      await this.tokens.deleteAllRefresh(id);
      await this.tokens.revokeAccessBefore(id);
    }
    return ok();
  }

  @Delete('member/:id')
  async deleteAccount(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    verifySelfOrAdmin(user, id);
    await this.members.deleteAccount(id);
    return ok();
  }

  @Get('members')
  @Roles('WM', 'SA')
  async allMembers() {
    return ok((await this.members.getAllMembers()).map(maskedContact));
  }

  /** 래퍼 없는 배열 (Spring과 같음). q가 없으면 Spring은 500 — 그대로 둔다(README 알려진 차이). */
  @Get('members/search')
  async search(@Query('q') q?: string, @Query('size') size?: string) {
    if (q == null) throw new Error('Required request parameter q is not present');
    const n = size == null ? 10 : Number.parseInt(size, 10);
    if (Number.isNaN(n)) throw new Error('size is not a number');
    return (await this.members.searchMembers(q, n)).map(withoutContact);
  }

  @Put('member/:id/role')
  @Roles('WM', 'SA')
  async changeRole(@Param('id', ParseIntPipe) id: number, @Body() body: { role?: string } | undefined) {
    return ok(await this.members.changeRole(id, body?.role));
  }

  /** 어드민 회원 정지·해제. 정지하면 모든 기기의 refresh token을 지워 다시 로그인하지 못하게 한다. */
  @Put('member/:id/status')
  @Roles('WM', 'SA')
  async changeStatus(@Param('id', ParseIntPipe) id: number, @Body() body: { status?: string } | undefined, @CurrentUser() user: AuthUser) {
    const r = await this.members.changeStatus(id, body?.status, user.id);
    if (r.status === 'SUSPENDED') await this.tokens.deleteAllRefresh(id).catch(() => undefined);
    this.log.log(`[ADMIN] member status: memberId=${id} status=${r.status} by memberId=${user.id}`);
    return ok(maskedContact(r));
  }
}

function verifySelfOrAdmin(user: AuthUser, id: number) {
  if (user.id !== id && !isAdmin(user)) throw AppError.of('FORBIDDEN');
}
