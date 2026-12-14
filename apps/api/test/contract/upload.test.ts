import sharp from 'sharp';
import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BASE, signupAndLogin } from './helpers.js';

const FAKE = process.env.FAKE_SUPABASE_URL ?? 'http://localhost:54321';
// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function upload(token: string | null, file: { data: Buffer; type: string; name: string } | null, folder?: string) {
  const form = new FormData();
  if (file) form.append('file', new Blob([new Uint8Array(file.data)], { type: file.type }), file.name);
  const q = folder === undefined ? '' : `?folder=${encodeURIComponent(folder)}`;
  const r = await fetch(`${BASE}/api/upload/image${q}`, {
    method: 'POST', body: form,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-Forwarded-For': `10.7.${Math.floor(Math.random() * 250)}.1` },
  });
  const text = await r.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* text */ }
  return { status: r.status, body };
}

describe('이미지 업로드 (/api/upload/image, 가짜 Supabase)', () => {
  it('성공 — {url,status} 래퍼 없음, folder/UUID.확장자, 서비스 키·upsert로 저장소에 올림', async () => {
    const u = await signupAndLogin();
    await fetch(`${FAKE}/__log`, { method: 'DELETE' });
    const r = await upload(u.token, { data: PNG, type: 'image/png', name: 'My.Photo.PNG' }, 'avatars');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ url: expect.stringMatching(/\/storage\/v1\/object\/public\/images\/avatars\/[0-9a-f-]{36}\.png$/), status: 'success' });
    const log: any = await (await fetch(`${FAKE}/__log`)).json();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ method: 'POST', contentType: 'image/png', auth: 'Bearer test-service-key', upsert: 'true', size: PNG.length });
    // 키가 UUID라 내용이 바뀌지 않는다 — 1년 캐시(생략하면 Supabase가 no-cache로 저장)
    expect((log as Array<{ cacheControl: string | null }>)[0].cacheControl).toBe('public, max-age=31536000, immutable');
    // Spring WebClient가 키의 `/`를 %2F로 인코딩해 보낸다(양쪽 같음)
    expect(log[0].url).toMatch(/^\/storage\/v1\/object\/images\/avatars%2F[0-9a-f-]{36}\.png$/);
    // 확장자는 파일 이름이 아니라 실제 형식에서(2026-11-27 보안 강화 — 이전엔 이름에 확장자가 없으면 jpg, 있으면 그 확장자)
    const def = await upload(u.token, { data: PNG, type: 'image/png', name: 'noext' });
    expect(def.body.url).toMatch(/\/images\/photos\/[0-9a-f-]{36}\.png$/);
    const renamed = await upload(u.token, { data: PNG, type: 'image/png', name: 'evil.html' });
    expect(renamed.body.url).toMatch(/\/images\/photos\/[0-9a-f-]{36}\.png$/);
  });

  it('잘못된 folder 400 {error}, 허용 안 되는 형식 500 C001(Spring StorageException 미처리), 비로그인 401, 20MB 초과 400 F002', async () => {
    const u = await signupAndLogin();
    for (const folder of ['../x', 'a/b', 'a b', 'x?y', 'x#y', 'a.b', '', 'x'.repeat(41)]) {
      const r = await upload(u.token, { data: PNG, type: 'image/png', name: 'a.png' }, folder);
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: '유효하지 않은 folder 값입니다.' });
    }
    const txt = await upload(u.token, { data: Buffer.from('hello'), type: 'text/plain', name: 'a.txt' });
    expect(txt.status).toBe(500);
    expect(txt.body).toMatchObject({ success: false, code: 'C001' });
    // 이미지라고 선언했지만 내용은 HTML — 실제 형식 검사로 거절(같은 StorageException 경로)
    const fake = await upload(u.token, { data: Buffer.from('<html><script>alert(1)</script></html>'), type: 'image/png', name: 'x.png' });
    expect(fake.status).toBe(500);
    expect(fake.body).toMatchObject({ success: false, code: 'C001' });
    expect((await upload(null, { data: PNG, type: 'image/png', name: 'a.png' })).status).toBe(401);
    const big = await upload(u.token, { data: Buffer.alloc(21 * 1024 * 1024, 1), type: 'image/png', name: 'big.png' });
    expect(big.status).toBe(400);
    expect(big.body).toMatchObject({ success: false, code: 'F002' });
  }, 60000);

  it('디코딩 폭탄(작은 PNG, 1억 3천만 화소) — 저장하지 않고 C001', async () => {
    const u = await signupAndLogin();
    const bomb = await sharp({ create: { width: 12000, height: 11000, channels: 3, background: '#102030' } }).png({ compressionLevel: 9 }).toBuffer();
    await fetch(`${FAKE}/__log`, { method: 'DELETE' });
    const r = await upload(u.token, { data: bomb, type: 'image/png', name: 'bomb.png' });
    expect(r.status).toBe(500);
    expect(r.body).toMatchObject({ success: false, code: 'C001' });
    expect(await (await fetch(`${FAKE}/__log`)).json()).toHaveLength(0);
  }, 60000);

  it('디코딩 폭탄(머리만 4억 화소 — sharp 기본 상한도 넘는 것) — 저장하지 않고 C001', async () => {
    const u = await signupAndLogin();
    await fetch(`${FAKE}/__log`, { method: 'DELETE' });
    const r = await upload(u.token, { data: pngHeader(20000, 20000), type: 'image/png', name: 'bomb.png' });
    expect(r.status).toBe(500);
    expect(r.body).toMatchObject({ success: false, code: 'C001' });
    expect(await (await fetch(`${FAKE}/__log`)).json()).toHaveLength(0);
  });
  it('multipart 칸 상한(2026-12-13) — 글자 칸이 너무 많거나 크면 400, 저장하지 않음', async () => {
    const u = await signupAndLogin();
    await fetch(`${FAKE}/__log`, { method: 'DELETE' });
    const send = async (fill: (f: FormData) => void) => {
      const form = new FormData();
      fill(form);
      form.append('file', new Blob([new Uint8Array(PNG)], { type: 'image/png' }), 'a.png');
      const r = await fetch(`${BASE}/api/upload/image`, { method: 'POST', body: form, headers: { Authorization: `Bearer ${u.token}`, 'X-Forwarded-For': `10.7.${Math.floor(Math.random() * 250)}.2` } });
      return { status: r.status, body: await r.json() };
    };
    const many = await send((f) => { for (let i = 0; i < 30; i++) f.append(`k${i}`, 'v'); });
    expect(many.status).toBe(400);
    expect(many.body).toMatchObject({ success: false, code: 'C002' });
    const big = await send((f) => f.append('note', 'x'.repeat(70 * 1024)));
    expect(big.status).toBe(400);
    const two = await send((f) => f.append('file', new Blob([new Uint8Array(PNG)], { type: 'image/png' }), 'b.png'));
    expect(two.status).toBe(400);
    expect(await (await fetch(`${FAKE}/__log`)).json()).toHaveLength(0);
  }, 30000);
});

/** 머리(IHDR)만 정상이고 화소 자료는 몇 바이트뿐인 PNG — 공격자가 만들 수 있는 모양 */
function pngHeader(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.alloc(64))), chunk('IEND', Buffer.alloc(0))]);
}
