import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import { SharedLimitService } from '../common/shared-limit.service.js';

/**
 * Spring JavaMailSender + `spring.mail.*`와 같은 환경 변수(MAIL_HOST/PORT/USERNAME/PASSWORD/FROM).
 * MAIL_HOST가 없거나 발송이 실패하면 false — 요청 자체는 실패시키지 않는다(Spring 정책과 같음).
 * Render Free는 SMTP 포트를 막는다(25·465·587, 실제로는 2525도 연결 시간 초과) → MAIL_HOST가 smtp.resend.com이면
 * SMTP 대신 Resend HTTPS API(443)로 보낸다. 키는 MAIL_PASSWORD(Resend SMTP 비밀번호 = API 키) 그대로.
 * 발송 상한: 하루 MAIL_DAILY_LIMIT(기본 100)·한 달 MAIL_MONTHLY_LIMIT(기본 3000) — Resend 무료 한도. 넘으면 보내지 않는다
 * (UTC 날짜·월 기준, Redis 공유 — 없으면 인스턴스 메모리). 상한의 1/5은 비밀번호 재설정 메일 몫으로 남긴다 — 공개 문의 폼 같은
 * 다른 메일이 한도를 다 써도 계정을 되찾는 메일은 나가게.
 */
@Injectable()
export class MailService {
  private readonly log = new Logger('MailService');
  private transporter: Transporter | null | undefined;

  constructor(private readonly limits: SharedLimitService) {}

  get from() {
    return process.env.MAIL_FROM || 'noreply@happiness.app';
  }

  private transport(): Transporter | null {
    if (this.transporter !== undefined) return this.transporter;
    const host = process.env.MAIL_HOST;
    if (!host) return (this.transporter = null);
    const port = Number(process.env.MAIL_PORT || 587);
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port !== 465, // starttls.enable=true
      auth: process.env.MAIL_USERNAME ? { user: process.env.MAIL_USERNAME, pass: process.env.MAIL_PASSWORD } : undefined,
      // 포트가 막힌 호스트(Render Free는 25·465·587 차단)에서 요청이 2분씩 붙잡히지 않게 짧게 끊는다
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    this.log.log(`메일 서버 ${host}:${port} 사용`);
    return this.transporter;
  }

  async send(to: string, subject: string, html: string, tag: string): Promise<boolean> {
    if (useResendApi()) return this.sendViaResend(to, subject, html, tag);
    const t = this.transport();
    if (!t) {
      this.log.warn(`[${tag}] 메일 서버 미설정(MAIL_HOST) — 메일을 보내지 못했습니다.`);
      return false;
    }
    if (!(await this.withinQuota(tag))) {
      this.log.warn(`[${tag}] 메일 발송 상한(하루 ${dailyLimit()}통·한 달 ${monthlyLimit()}통)에 닿아 보내지 않았습니다.`);
      return false;
    }
    try {
      await t.sendMail({ from: this.from, to, subject, html });
      return true;
    } catch (e) {
      this.log.warn(`[${tag}] 메일 발송 실패: ${(e as Error).message}`);
      return false;
    }
  }

  /** Resend HTTPS API — SMTP 포트가 막힌 호스트용. 상한은 SMTP와 같다 */
  private async sendViaResend(to: string, subject: string, html: string, tag: string): Promise<boolean> {
    const key = process.env.MAIL_PASSWORD;
    if (!key) {
      this.log.warn(`[${tag}] MAIL_PASSWORD(Resend API 키)가 없어 메일을 보내지 못했습니다.`);
      return false;
    }
    if (!(await this.withinQuota(tag))) {
      this.log.warn(`[${tag}] 메일 발송 상한(하루 ${dailyLimit()}통·한 달 ${monthlyLimit()}통)에 닿아 보내지 않았습니다.`);
      return false;
    }
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: this.from, to: [to], subject, html }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const body = (await res.text()).slice(0, 300);
        this.log.warn(`[${tag}] 메일 발송 실패(Resend ${res.status}): ${body}`);
        return false;
      }
      return true;
    } catch (e) {
      this.log.warn(`[${tag}] 메일 발송 실패(Resend): ${(e as Error).message}`);
      return false;
    }
  }

  /** 오늘(UTC)·이번 달 발송 수를 하나 올리고 상한 안인지 — 실패한 발송도 한 통으로 센다(보수적).
   *  재설정 메일이 아니면 먼저 "남은 몫을 뺀 상한"을 따로 센다(넘으면 전체 수는 올리지 않는다) */
  private async withinQuota(tag: string): Promise<boolean> {
    const now = new Date().toISOString();
    if (!RESERVED_TAGS.has(tag)) {
      if (!(await this.limits.allow(`mail:day-other:${now.slice(0, 10)}`, dailyLimit() - reserve(dailyLimit()), 25 * 60 * 60))) return false;
      if (!(await this.limits.allow(`mail:month-other:${now.slice(0, 7)}`, monthlyLimit() - reserve(monthlyLimit()), 32 * 24 * 60 * 60))) return false;
    }
    const day = await this.limits.allow(`mail:day:${now.slice(0, 10)}`, dailyLimit(), 25 * 60 * 60);
    if (!day) return false;
    return this.limits.allow(`mail:month:${now.slice(0, 7)}`, monthlyLimit(), 32 * 24 * 60 * 60);
  }
}

/** 한도에 몫을 남겨 두는 메일 — 계정을 되찾는 메일 */
const RESERVED_TAGS = new Set(['password-reset']);

export function reserve(limit: number) {
  return Math.floor(limit / 5);
}

function useResendApi() {
  return (process.env.MAIL_HOST || '').toLowerCase() === 'smtp.resend.com';
}

function dailyLimit() {
  return positiveInt(process.env.MAIL_DAILY_LIMIT, 100);
}

function monthlyLimit() {
  return positiveInt(process.env.MAIL_MONTHLY_LIMIT, 3000);
}

function positiveInt(v: string | undefined, fallback: number) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}
