import { Body, Controller, Delete, Get, HttpCode, Logger, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { AvailabilityResponse } from '@happiness/api-contract';
import { ok } from '../common/api-response.js';
import { header } from '../common/xss-query.middleware.js';
import { clientIp } from '../common/client-ip.js';
import { AppError } from '../common/app-error.js';
import { MemberService, ProfileUpdateRequest, SignUpRequest } from '../member/member.service.js';
import { maskedContact, withoutContact } from '../member/member.mapper.js';
import { AuthUser, CurrentUser, Public, Roles, isAdmin } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { TokenStore } from './token-store.js';

/**
 * `/api/auth/**` (Spring AuthController). 아직 없는 것(OAuth, 탈퇴 DELETE member/{id})은
 * 레거시 프록시로 Spring이 처리한다. 계정 찾기는 AccountRecoveryController.
 */
@Controller('api/auth')
export class AuthController {
  private readonly log = new Logger('AdminMember');

  constructor(private readonly members: MemberService, private readonly auth: AuthService, private readonly tokens: TokenStore) {}

  @Public()
  @Post('signup')
  @HttpCode(201)
  async signup(@Body() body: SignUpRequest) {
    return ok(await this.members.signUp(body ?? {}));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { email: string; password: string; deviceId?: string }, @Req() req: Request) {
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
  async checkEmail(@Query('email') email: string) {
    return ok({ available: await this.members.isEmailAvailable(email ?? '') } satisfies AvailabilityResponse);
  }

  @Public()
  @Get('check-profile-name')
  async checkProfileName(@Query('name') name: string) {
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
    // 다른 곳에 남은 로그인을 끊는다 — access token은 바로, 다른 기기의 refresh token도(본인이면 지금 기기는 남김)
    await this.tokens.revokeAccessTokens(id);
    const device = header(req, 'x-device-id');
    await this.tokens.deleteAllRefresh(id, user.id === id ? (device && device.trim() ? device : 'default') : undefined);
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
    if (r.status === 'SUSPENDED') {
      await this.tokens.deleteAllRefresh(id).catch(() => undefined);
      await this.tokens.revokeAccessTokens(id);
    }
    this.log.log(`[ADMIN] member status: memberId=${id} status=${r.status} by memberId=${user.id}`);
    return ok(maskedContact(r));
  }
}

function verifySelfOrAdmin(user: AuthUser, id: number) {
  if (user.id !== id && !isAdmin(user)) throw AppError.of('FORBIDDEN');
}
