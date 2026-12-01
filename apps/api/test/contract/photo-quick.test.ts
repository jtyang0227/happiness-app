import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { BASE, IS_SPRING, call, signupAndLogin } from './helpers.js';

/** 쉬운 사진 등록 `POST /api/photos/quick` — 새 API 전용(Spring엔 없음) */
const FAKE = process.env.FAKE_SUPABASE_URL ?? 'http://localhost:54321';

async function quick(token: string | null, meta: unknown, file?: { data: Buffer; type: string; name: string }) {
  const form = new FormData();
  if (file) form.append('file', new Blob([new Uint8Array(file.data)], { type: file.type }), file.name);
  if (meta !== undefined) form.append('meta', typeof meta === 'string' ? meta : JSON.stringify(meta));
  const r = await fetch(`${BASE}/api/photos/quick`, {
    method: 'POST', body: form,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-Forwarded-For': `10.7.${Math.floor(Math.random() * 250)}.1` },
  });
  const text = await r.text();
  try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: text }; }
}

const jpeg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 30, g: 90, b: 200 } } }).jpeg().toBuffer();

describe.skipIf(IS_SPRING)('쉬운 사진 등록 (/api/photos/quick)', () => {
  it('201 — 로그인 회원 명의, 본 이미지 2048·썸네일 512 두 번 업로드, 비율·색 자동, 빈 제목은 날짜', async () => {
    const u = await signupAndLogin();
    await fetch(`${FAKE}/__log`, { method: 'DELETE' });
    const r = await quick(u.token, { title: '  ', genre: 'LANDSCAPE' }, { data: await jpeg(3000, 2000), type: 'image/jpeg', name: 'IMG_0001.jpg' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'success', message: '사진이 등록되었습니다.' });
    const d = r.body.data;
    expect(d).toMatchObject({ memberId: u.id, imageRatio: '3:2', genre: 'LANDSCAPE', gridColSpan: 6 });
    expect(d.title).toMatch(/^\d{4}\.\d{2}\.\d{2} 사진$/);
    expect(d.dominantColor).toMatch(/^#[0-9A-F]{6}$/);
    expect(d.colorMood).toBeTruthy();
    expect(d.imageUrl).toMatch(/\/images\/photos\/[0-9a-f-]{36}\.jpg$/);
    expect(d.thumbnailUrl).toMatch(/\/images\/photos\/thumbs\/[0-9a-f-]{36}\.jpg$/);
    const log: any = await (await fetch(`${FAKE}/__log`)).json();
    expect(log).toHaveLength(2);
    const listed = await call('GET', `/api/photos?memberId=${u.id}`);
    expect(listed.body.data.map((p: any) => p.id)).toEqual([d.id]);
    // 삭제하면 본 이미지·썸네일 두 객체 삭제 요청
    await fetch(`${FAKE}/__log`, { method: 'DELETE' });
    expect((await call("DELETE", `/api/photos/${d.id}`, { token: u.token })).status).toBe(200);
    const del: any = await (await fetch(`${FAKE}/__log`)).json();
    const uid = d.imageUrl.replace(/^.*\/photos\//, '');
    expect(del.filter((x: any) => x.method === 'DELETE').map((x: any) => JSON.parse(x.body).prefixes[0])).toEqual([`photos/${uid}`, `photos/thumbs/${uid}`]);
  });

  it('제목은 이스케이프하지 않고 그대로, 요청 비율·색 분위기가 우선', async () => {
    const u = await signupAndLogin();
    const r = await quick(u.token, { title: '노을 & <바다>', imageRatio: '1:1', colorMood: 'SERENE' }, { data: await jpeg(400, 300), type: 'image/jpeg', name: 'a.jpg' });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ title: '노을 & <바다>', imageRatio: '1:1', colorMood: 'SERENE' });
  });

  it('파일 없음·이미지 아님·잘못된 meta 400 {status:error}, 비로그인 401, 아무것도 저장되지 않음', async () => {
    const u = await signupAndLogin();
    const img = { data: await jpeg(20, 20), type: 'image/jpeg', name: 'a.jpg' };
    expect(await quick(u.token, {})).toEqual({ status: 400, body: { status: 'error', message: '사진 파일이 필요합니다.' } });
    const txt = await quick(u.token, {}, { data: Buffer.from('hello'), type: 'image/jpeg', name: 'a.jpg' });
    expect(txt.status).toBe(400);
    expect(txt.body.status).toBe('error');
    expect((await quick(u.token, '{bad', img)).status).toBe(400);
    expect((await quick(null, {}, img)).status).toBe(401);
    expect((await call('GET', `/api/photos?memberId=${u.id}`)).body.data).toEqual([]);
  });
});
