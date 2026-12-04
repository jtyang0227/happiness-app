import { Controller, Get, Header } from '@nestjs/common';
import type { CanaryFlags } from '@happiness/api-contract';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { CanaryService } from './canary.service.js';

@Controller('api/flags')
export class CanaryController {
  constructor(private readonly canary: CanaryService) {}

  /** 공개 — 로그인했으면 그 회원 기준, 아니면 100% 플래그만 true. 래퍼 없음 */
  @Public()
  @Get()
  @Header('Cache-Control', 'no-store')
  flags(@CurrentUser() user?: AuthUser) {
    return { flags: this.canary.flagsFor(user?.id) } satisfies CanaryFlags;
  }
}
