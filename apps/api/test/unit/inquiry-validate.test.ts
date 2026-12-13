import { describe, expect, it } from 'vitest';
import { INQUIRY_MAX, inquiryProblem } from '../../src/inquiry/inquiry.controller.js';
import { reserve } from '../../src/mail/mail.service.js';

const base = { receiverMemberId: 1, senderName: '김', senderEmail: 'k@x.com', shootType: null, shootDate: null, budget: null, message: '안녕하세요', sourceSeriesId: null };

describe('공개 문의 입력 검사', () => {
  it('정상 값은 통과(앞뒤 공백은 뗀 길이로 본다)', () => {
    expect(inquiryProblem(base)).toBeNull();
    expect(inquiryProblem({ ...base, senderEmail: '  k@x.com ', senderName: ` ${'가'.repeat(INQUIRY_MAX.senderName)} ` })).toBeNull();
  });
  it('필수·형식·길이 — DB 열보다 긴 값은 저장 전에 400', () => {
    expect(inquiryProblem({ ...base, senderEmail: 'not-an-email' })).toBe('이메일 형식이 올바르지 않습니다.');
    expect(inquiryProblem({ ...base, senderName: '가'.repeat(51) })).toMatch(/이름.*50자/);
    expect(inquiryProblem({ ...base, shootType: '가'.repeat(21) })).toMatch(/촬영 종류.*20자/);
    expect(inquiryProblem({ ...base, shootDate: '1'.repeat(51) })).toMatch(/희망 날짜/);
    expect(inquiryProblem({ ...base, budget: '1'.repeat(101) })).toMatch(/예산/);
    expect(inquiryProblem({ ...base, message: 'a'.repeat(5001) })).toMatch(/메시지.*5000자/);
    expect(inquiryProblem({ ...base, senderEmail: `${'a'.repeat(95)}@x.com` })).toMatch(/이메일.*100자/);
  });
});

describe('메일 한도 — 비밀번호 재설정 몫', () => {
  it('상한의 1/5을 남긴다', () => {
    expect(reserve(100)).toBe(20);
    expect(reserve(3000)).toBe(600);
    expect(reserve(3)).toBe(0);
  });
});

describe('메일 한도 — 다른 메일이 다 써도 재설정 메일은 나간다', () => {
  it('하루 5통: 문의 알림은 4통까지, 재설정 메일은 남은 1통을 쓴다', async () => {
    const { SharedLimitService } = await import('../../src/common/shared-limit.service.js');
    const { MailService } = await import('../../src/mail/mail.service.js');
    const env = { ...process.env };
    Object.assign(process.env, { MAIL_HOST: 'smtp.resend.com', MAIL_PASSWORD: 'test-key', MAIL_DAILY_LIMIT: '5', MAIL_MONTHLY_LIMIT: '100' });
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response('{}', { status: 200 })) as typeof fetch;
    try {
      const mail = new MailService(new SharedLimitService({ redis: async () => null } as never));
      const inquiry = [];
      for (let i = 0; i < 6; i++) inquiry.push(await mail.send('a@x.com', 's', 'h', 'Inquiry'));
      expect(inquiry).toEqual([true, true, true, true, false, false]);
      expect(await mail.send('a@x.com', 's', 'h', 'password-reset')).toBe(true);
      expect(await mail.send('a@x.com', 's', 'h', 'password-reset')).toBe(false); // 전체 상한 5통
    } finally {
      globalThis.fetch = realFetch;
      process.env = env;
    }
  });
});
