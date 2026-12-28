import { afterAll, describe, expect, it } from 'vitest';
import { closeDb } from './db.js';
import { IS_SPRING, call, signupAndLogin } from './helpers.js';

// 핀 길잡이(PROMPT_happy-app-guide.md) — 앱 어디서든 한 마디. 답은 앱 안내 표 안에서만, 링크도 표의 앱 안 주소만.
afterAll(closeDb);

const ask = (token: string | undefined, text: string, screen?: string) =>
  call('POST', '/api/happy/chat', { token, body: screen === undefined ? { text } : { text, screen } });

const appPaths = (links: { path: string }[]) => links.every((l) => l.path.startsWith('/') && !l.path.startsWith('//'));

describe.skipIf(IS_SPRING)('핀 길잡이', () => {
  it('로그인 없이 길 안내, 빈 말·너무 긴 말은 400', async () => {
    expect((await ask(undefined, '  ')).status).toBe(400);
    expect((await ask(undefined, '가'.repeat(301))).status).toBe(400);
    const r = await ask(undefined, '사진 어떻게 올려?');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ kind: 'GUIDE', source: 'RULE', agent: null });
    expect(r.body.links[0]).toMatchObject({ id: 'upload', path: '/photo/new' });
    expect(r.body.reply).toContain('로그인');
    expect(appPaths(r.body.links)).toBe(true);
  });

  it('하려는 일이 분명하면 그 일의 단추 순서로', async () => {
    const user = await signupAndLogin();
    const r = await ask(user.token, '예약 받는 법 알려줘');
    expect(r.body).toMatchObject({ kind: 'GUIDE', source: 'RULE' });
    expect(r.body.links[0]).toMatchObject({ id: 'bookings', path: '/bookings' });
    expect(r.body.steps.length).toBeGreaterThan(1);
    expect(r.body.steps.join(' ')).toContain("'가용 시간 설정'");
    const guest = await ask(undefined, '비번 까먹었어');
    expect(guest.body.steps.join(' ')).toContain("'재설정 메일 받기'");
  });

  it('지금 화면 설명 — 경로와 tab만 본다', async () => {
    const r = await ask(undefined, '이 화면은 뭐야?', '/explore?tab=works&q=비밀');
    expect(r.body.kind).toBe('SCREEN');
    expect(r.body.reply).toContain('작업 둘러보기');
    const bad = await ask(undefined, '이 화면은 뭐야?', 'https://evil.example/x');
    expect(bad.body.kind).not.toBe('SCREEN');
  });

  it('막혔을 때는 순서와 연락처', async () => {
    const r = await ask(undefined, '업로드가 안 돼요');
    expect(r.body.kind).toBe('ERROR');
    expect(r.body.steps.join(' ')).toContain('support@happiness.io.kr');
  });

  it('다음 할 일·모임 맡기기는 로그인 회원만', async () => {
    const guest = await ask(undefined, '오늘 뭐 하면 돼?');
    expect(guest.body.kind).toBe('HELP');
    expect(guest.body.links.map((l: { id: string }) => l.id)).toEqual(['login', 'signup']);
    const u = await signupAndLogin();
    const next = await ask(u.token, '오늘 뭐 하면 돼?');
    expect(next.body.kind).toBe('NEXT');
    expect(next.body.links[0]).toMatchObject({ path: '/photo/new' }); // 사진이 없는 새 회원
    const open = await ask(u.token, '다음 주 토요일 한강 야경 출사, 6명 모아줘');
    expect(open.body.kind).toBe('AGENT');
    expect(open.body.agent).toMatchObject({ intent: 'OPEN' });
    expect(open.body.agent.plan.draft).toMatchObject({ location: '한강', maxParticipants: 6 });
  });

  it('내 포트폴리오 링크는 내 주소로', async () => {
    const u = await signupAndLogin();
    const r = await ask(u.token, '내 포트폴리오 어디서 봐?');
    expect(r.body.kind).toBe('GUIDE');
    expect(r.body.links.find((l: { id: string }) => l.id === 'portfolio')?.path).toBe(`/portfolio/${u.profileName}`);
    const g = await ask(undefined, '내 포트폴리오 어디서 봐?');
    expect(g.body.links.find((l: { id: string }) => l.id === 'portfolio')).toBeUndefined();
  });
});
