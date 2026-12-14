import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { now } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MemberResponse, toMemberResponse } from '../member/member.mapper.js';
import { appleJwksResolver, isAppleEmailVerified, verifyAppleIdToken } from './apple-id-token.js';

/**
 * Spring Kakao/Google/Naver/AppleOAuthService에서 옮김. 카카오·구글·네이버 실패는 400(코드 없음)·401(공급자 거절)·503(설정 문제)으로
 * 돌려준다(2026-12-13 — 예전 카카오·네이버는 Spring처럼 모두 500). Apple은 콜백이 302로 처리한다.
 */
@Injectable()
export class OAuthService {
  private readonly log = new Logger('OAuthService');
  private readonly appleKeys = appleJwksResolver();
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Kakao — Google과 같은 실패 규칙(2026-12-13): code 없음 400, 서버 키 미설정 503, 서버 설정 오류 503, 공급자 거절 401.
   * 예전엔 모든 실패가 500이었다(Spring 1:1). 폼 값은 인코딩해 보낸다.
   */
  async kakao(code?: string): Promise<MemberResponse> {
    if (!code || !code.trim()) throw AppError.badInput('인증 코드가 없습니다. 다시 시도해 주세요.');
    const c = cfg('KAKAO', 'http://localhost:3000/oauth/kakao/callback');
    if (!c.id) throw AppError.status(503, '카카오 로그인이 아직 설정되지 않았습니다.');
    let info: any;
    try {
      const form: Record<string, string> = { grant_type: 'authorization_code', client_id: c.id, redirect_uri: c.redirect, code };
      if (c.secret) form.client_secret = c.secret; // 카카오는 Client Secret을 켜 둔 앱만 필요
      const token = await fetchJson('https://kauth.kakao.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body: new URLSearchParams(form).toString(),
      });
      info = await fetchJson('https://kapi.kakao.com/v2/user/me', {
        headers: { Authorization: `Bearer ${required(token.access_token)}`, 'Content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
      });
      required(info.id);
    } catch (e) {
      throw this.providerFailure('카카오', 'Kakao', e);
    }
    const account = info.kakao_account ?? {};
    const name = typeof account.profile?.nickname === 'string' && account.profile.nickname.trim() ? account.profile.nickname.trim().slice(0, 50) : '카카오 사용자';
    // 카카오가 확인한 이메일만 기존 계정에 연결한다(확인 안 된 주소로 남의 계정에 들어가지 못하게, 2026-12-11)
    const verified = account.is_email_verified === true && account.is_email_valid !== false && typeof account.email === 'string';
    return this.findOrCreate('kakao', String(info.id), verified ? account.email.trim().toLowerCase() : `${info.id}@kakao.user`, name);
  }

  /** 공급자 호출 실패 → 사용자에게 알맞은 상태. 서버 설정 오류(다시 눌러도 안 됨)만 503, 나머지는 401 — 비밀값은 로그에 남기지 않는다 */
  private providerFailure(label: string, tag: string, e: unknown): AppError {
    const reason = (e as OAuthHttpError).oauthError;
    if (reason && CONFIG_ERRORS.has(reason)) {
      this.log.error(`[OAUTH] ${tag} 설정 오류 - ${reason}`);
      return AppError.status(503, `${label} 로그인 설정에 문제가 있어요. 운영자에게 알려 주세요.`);
    }
    this.log.warn(`[OAUTH] ${tag} 인증 실패 - ${(e as Error).message}`);
    if (reason === 'invalid_grant') return AppError.status(401, '인증 코드가 만료됐거나 이미 사용됐어요. 다시 시도해 주세요.');
    return AppError.status(401, `${label} 인증에 실패했습니다. 다시 시도해 주세요.`);
  }

  /**
   * Google — 다른 공급자와 달리 실패를 사용자에게 알맞은 상태로 돌려준다(2026-12-11, Spring 컷오버 후라 1:1 호환 불필요):
   * code 없음 400, 서버 키 미설정 503, 공급자 거절 401. 이메일은 Google이 확인한 것(verified_email)만 기존 계정에 연결한다
   * — 확인 안 된 주소로 남의 이메일 가입 계정에 들어가지 못하게.
   */
  async google(code?: string): Promise<MemberResponse> {
    if (!code || !code.trim()) throw AppError.badInput('인증 코드가 없습니다. 다시 시도해 주세요.');
    const c = cfg('GOOGLE', 'http://localhost:3000/oauth/google/callback');
    if (!c.id || !c.secret) throw AppError.status(503, 'Google 로그인이 아직 설정되지 않았습니다.');
    let info: any;
    try {
      const token = await fetchJson('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', client_id: c.id, client_secret: c.secret, redirect_uri: c.redirect, code }).toString(),
      });
      info = await fetchJson('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { Authorization: `Bearer ${required(token.access_token)}` } });
      required(info.id);
    } catch (e) {
      const reason = (e as OAuthHttpError).oauthError;
      // 서버 설정이 틀린 경우(비밀값·주소)는 다시 눌러도 안 되므로 구분해 알린다 — 값 자체는 로그에 남기지 않는다
      if (reason && GOOGLE_CONFIG_ERRORS.has(reason)) {
        const detail = (e as OAuthHttpError).oauthDescription;
        this.log.error(`[OAUTH] Google 설정 오류 - ${reason}${detail ? ` "${detail}"` : ''} (${configShape(c)})`);
        throw AppError.status(503, 'Google 로그인 설정에 문제가 있어요. 운영자에게 알려 주세요.');
      }
      this.log.warn(`[OAUTH] Google 인증 실패 - ${(e as Error).message}`);
      if (reason === 'invalid_grant') throw AppError.status(401, '인증 코드가 만료됐거나 이미 사용됐어요. 다시 시도해 주세요.');
      throw AppError.status(401, 'Google 인증에 실패했습니다. 다시 시도해 주세요.');
    }
    const providerId = String(info.id);
    const verified = info.verified_email === true && typeof info.email === 'string' && info.email.includes('@');
    const email = verified ? String(info.email).trim().toLowerCase() : `${providerId}@google.user`;
    const name = typeof info.name === 'string' && info.name.trim() ? info.name.trim().slice(0, 50) : 'Google 사용자';
    const member = await this.findOrCreate('google', providerId, email, name);
    this.log.log(`[OAUTH] Google 로그인 - memberId=${member.id}`);
    return member;
  }

  /** Naver — 카카오·Google과 같은 실패 규칙(2026-12-13). 네이버는 토큰 오류도 HTTP 200 + {error}로 준다 */
  async naver(code?: string, state?: string): Promise<MemberResponse> {
    if (!code || !code.trim()) throw AppError.badInput('인증 코드가 없습니다. 다시 시도해 주세요.');
    const c = cfg('NAVER', 'http://localhost:3000/oauth/naver/callback');
    if (!c.id || !c.secret) throw AppError.status(503, '네이버 로그인이 아직 설정되지 않았습니다.');
    let res: any;
    try {
      const q = new URLSearchParams({ grant_type: 'authorization_code', client_id: c.id, client_secret: c.secret, redirect_uri: c.redirect, code });
      if (state != null && state.trim() !== '') q.set('state', state);
      const token = await fetchJson(`https://nid.naver.com/oauth2.0/token?${q.toString()}`);
      if (typeof token.error === 'string') throw oauthError(`OAuth naver token ${token.error}`, token.error);
      const root = await fetchJson('https://openapi.naver.com/v1/nid/me', { headers: { Authorization: `Bearer ${required(token.access_token)}` } });
      res = required(root.response);
      required(res.id);
    } catch (e) {
      throw this.providerFailure('네이버', 'Naver', e);
    }
    const providerId = String(res.id);
    const email = naverEmail(res.email, providerId);
    const name = 'name' in res ? String(res.name) : 'nickname' in res ? String(res.nickname) : '네이버 사용자';
    return this.findOrCreate('naver', providerId, email, name);
  }

  /**
   * Apple form_post. id_token은 Apple 공개키로 서명·iss·aud(APPLE_CLIENT_ID)·만료를 확인한다(2026-12-11 보안 수정 —
   * 예전엔 서명을 안 봐서 가짜 토큰에 남의 이메일을 넣으면 그 계정으로 로그인됐다). APPLE_CLIENT_ID가 없으면 거절.
   * 기존 이메일 계정 연결은 Apple이 확인한 이메일(email_verified)일 때만.
   */
  async apple(idToken?: string, userJson?: string): Promise<MemberResponse> {
    if (idToken == null || idToken.trim() === '') throw new Error('Apple id_token이 없습니다.');
    const clientId = (process.env.APPLE_CLIENT_ID ?? '').trim();
    if (!clientId) {
      this.log.warn('[OAUTH] Apple 로그인 요청 거절 - APPLE_CLIENT_ID 미설정');
      throw new Error('Apple 로그인이 설정되지 않았습니다.');
    }
    let payload;
    try {
      payload = await verifyAppleIdToken(idToken.trim(), clientId, this.appleKeys);
    } catch (e) {
      this.log.warn(`[OAUTH] Apple id_token 거절 - ${(e as Error).message}`);
      throw e;
    }
    const providerId = String(payload.sub);
    const email = isAppleEmailVerified(payload) ? String(payload.email).trim().toLowerCase() : `${providerId}@privaterelay.appleid.com`;
    let name = 'Apple 사용자';
    if (userJson != null && userJson.trim() !== '') {
      try {
        const n = JSON.parse(userJson).name;
        if (n) {
          const full = `${n.firstName ?? ''} ${n.lastName ?? ''}`.trim();
          if (full) name = full;
        }
      } catch { /* Spring도 무시 */ }
    }
    return this.findOrCreate('apple', providerId, email, name);
  }

  get appleFrontendRedirect() {
    return process.env.APPLE_FRONTEND_REDIRECT_URI || 'http://localhost:3000/oauth/apple/result';
  }

  private async findOrCreate(provider: string, providerId: string, email: string, name: string): Promise<MemberResponse> {
    const byProvider = await this.prisma.members.findFirst({ where: { provider, provider_id: providerId } });
    if (byProvider) return toMemberResponse(byProvider);
    if (email != null) {
      const byEmail = await this.prisma.members.findUnique({ where: { email } });
      if (byEmail) return toMemberResponse(byEmail);
    }
    const t = now();
    const m = await this.prisma.members.create({
      data: {
        email, name, tel: '', password: null, status: 'ACTIVE', authority: 'US', provider, provider_id: providerId,
        public_profile: true, email_notifications: true, created_at: t, updated_at: t,
      },
    });
    return toMemberResponse(m);
  }
}

/**
 * 네이버가 주는 email은 사용자가 바꾼 '연락처 이메일'일 수 있고 확인 여부도 오지 않는다 — 네이버 자기 메일(@naver.com)일 때만
 * 실제 주소로 쓰고(= 기존 같은 이메일 계정에 연결), 그 밖은 Google·카카오의 미확인 이메일처럼 자리 이메일(2026-12-13 보안 수정 —
 * 예전엔 아무 주소나 그대로 믿어 남의 이메일을 연락처로 적은 네이버 계정이 그 사람 계정으로 들어갈 수 있었다)
 */
export function naverEmail(raw: unknown, providerId: string): string {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return /^[^@\s]+@naver\.com$/.test(email) ? email : `${providerId}@naver.user`;
}

/**
 * Apple 로그인 뒤 웹으로 돌아갈 주소 — 토큰을 쿼리가 아니라 # 뒤에 싣는다(2026-12-13). # 뒤는 브라우저가 서버로 보내지 않아
 * Vercel 접근 기록·Referer에 토큰이 남지 않는다. 웹 AppleResultPage는 #을 먼저 읽고(예전 ?도 읽음) 주소에서 지운다.
 */
export function appleResultUrl(base: string, accessToken: string, refreshToken: string, memberId: number | string): string {
  const q = new URLSearchParams({ accessToken, refreshToken, memberId: String(memberId) });
  return `${base.split('#')[0]}#${q.toString()}`;
}

/** 토큰 교환에서 이 오류면 코드가 아니라 서버 설정 문제(틀린 비밀값·등록 안 된 주소) */
const GOOGLE_CONFIG_ERRORS = new Set(['invalid_client', 'unauthorized_client', 'redirect_uri_mismatch']);
/** 카카오·네이버 — 같은 표준 코드(네이버는 unauthorized_client를, 카카오는 invalid_client를 쓴다) */
const CONFIG_ERRORS = GOOGLE_CONFIG_ERRORS;

function oauthError(message: string, code: string): OAuthHttpError {
  const err: OAuthHttpError = new Error(message);
  err.oauthError = /^[a-z_]{1,40}$/.test(code) ? code : undefined;
  return err;
}

/** 대시보드에 붙여 넣다 따라온 앞뒤 공백·줄바꿈은 지운다(공백이 섞인 비밀값은 공급자가 invalid_client로 거절) */
function cfg(prefix: string, defaultRedirect: string) {
  return {
    id: (process.env[`${prefix}_CLIENT_ID`] ?? '').trim(),
    secret: (process.env[`${prefix}_CLIENT_SECRET`] ?? '').trim(),
    redirect: (process.env[`${prefix}_REDIRECT_URI`] ?? '').trim() || defaultRedirect,
  };
}

type OAuthHttpError = Error & { oauthError?: string; oauthDescription?: string };

/**
 * 설정 오류 진단용 — 공개값인 ID·주소는 그대로, 비밀값은 길이와 Google 형식(GOCSPX-) 여부만 남긴다.
 * Google 설명이 "The OAuth client was not found."면 ID, "Unauthorized"면 비밀값이 틀린 것.
 */
export function configShape(c: { id: string; secret: string; redirect: string }): string {
  const secretKind = c.secret.startsWith('GOCSPX-') ? 'GOCSPX' : 'other';
  return `id=${c.id} redirect=${c.redirect} secret=${secretKind}/${c.secret.length}자`;
}

/** RestTemplate처럼 4xx/5xx면 예외 — OAuth 표준 오류 코드(error)와 짧은 설명(error_description, 글자 제한)만 붙인다(본문은 남기지 않음) */
async function fetchJson(url: string, init?: RequestInit): Promise<any> {
  // 공급자가 응답하지 않아도 로그인 요청이 오래 붙잡히지 않게 10초에서 끊는다
  const r = await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) });
  const text = await r.text();
  if (!r.ok) {
    let code: string | undefined;
    let description: string | undefined;
    try {
      const body = JSON.parse(text);
      const e = body?.error;
      if (typeof e === 'string' && /^[a-z_]{1,40}$/.test(e)) code = e;
      const d = body?.error_description;
      if (typeof d === 'string' && /^[A-Za-z0-9 .,'_-]{1,100}$/.test(d)) description = d;
    } catch { /* 본문이 JSON이 아니면 코드 없음 */ }
    const err: OAuthHttpError = new Error(`OAuth ${r.status}${code ? ` ${code}` : ''} ${url.split('?')[0]}`);
    err.oauthError = code;
    err.oauthDescription = description;
    throw err;
  }
  return JSON.parse(text);
}

function required<T>(v: T | undefined | null): T {
  if (v == null) throw new Error('OAuth 응답 파싱 실패');
  return v;
}
