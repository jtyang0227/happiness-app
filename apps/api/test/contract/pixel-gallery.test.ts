import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, pixelGalleryRows } from './db.js';
import { LOCAL_DATE_TIME, call, createPhoto, signupAndLogin, uniq } from './helpers.js';

afterAll(closeDb);

/** 10×8 방 — 위쪽 벽 두 칸, 한 칸에 아래를 보는 액자 */
const room = (photoId: number, extra: Record<string, unknown> = {}) => ({
  grid: { w: 10, h: 8 },
  theme: 'mint',
  walls: [{ x: 2, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 0 }],
  frames: [{ x: 2, y: 0, face: 'down', photoId, memo: '버림' }],
  spawn: { x: 4, y: 4 },
  unknown: true,
  ...extra,
});

describe('픽셀 전시장 (래퍼 없는 JSON)', () => {
  it('처음엔 빈 값 → 저장(정규화) → 다시 읽기 → 공개 → 포트폴리오 입구·공개 조회', async () => {
    const u = await signupAndLogin();
    const p1 = await createPhoto(u, { imageUrl: 'https://x/g1.jpg' });

    expect((await call('GET', '/api/gallery/mine')).status).toBe(401);
    const empty = await call('GET', '/api/gallery/mine', { token: u.token });
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ layout: null, avatar: null, published: false, updatedAt: null, photos: [] });

    const s = await call('PUT', '/api/gallery/mine', { token: u.token, body: { layout: room(p1), avatar: { hair: 2, skin: 1, extra: 9 } } });
    expect(s.status).toBe(200);
    expect(s.body.layout).toEqual({
      version: 1,
      grid: { w: 10, h: 8 },
      theme: 'mint',
      walls: [{ x: 2, y: 0 }, { x: 3, y: 0 }],
      frames: [{ x: 2, y: 0, face: 'down', photoId: p1 }],
      spawn: { x: 4, y: 4 },
    });
    expect(s.body.avatar).toEqual({ hair: 2, hairColor: 0, skin: 1, outfit: 0, outfitColor: 0 });
    expect(s.body.published).toBe(false);
    expect(s.body.updatedAt).toMatch(LOCAL_DATE_TIME);
    expect(s.body.photos.map((p: any) => p.id)).toEqual([p1]);
    expect((await call('GET', '/api/gallery/mine', { token: u.token })).body).toEqual(s.body);

    // 공개 전에는 404, 포트폴리오 입구도 없음
    const closed = await call('GET', `/api/portfolio/${u.profileName}/gallery`);
    expect(closed.status).toBe(404);
    expect(closed.body).toMatchObject({ code: '404', message: '아직 문을 열지 않은 전시장이에요.' });
    expect((await call('GET', `/api/portfolio/${u.profileName}`)).body.pixelGallery).toBe(false);

    // 보낸 칸만 바뀐다 — 공개만 켜도 배치·캐릭터는 그대로
    const pub = await call('PUT', '/api/gallery/mine', { token: u.token, body: { published: true } });
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({ published: true, layout: s.body.layout, avatar: s.body.avatar });

    const g = await call('GET', `/api/portfolio/${u.profileName}/gallery`);
    expect(g.status).toBe(200);
    expect(Object.keys(g.body).sort()).toEqual(['avatar', 'layout', 'owner', 'photos', 'updatedAt']);
    expect(g.body.owner).toEqual({ name: '테스터', profileName: u.profileName, avatarUrl: null });
    expect(g.body.layout.frames).toEqual([{ x: 2, y: 0, face: 'down', photoId: p1 }]);
    expect(g.body.photos).toHaveLength(1);
    expect(g.body.photos[0]).toMatchObject({ id: p1, imageUrl: 'https://x/g1.jpg', memberName: '테스터' });
    expect(JSON.stringify(g.body)).not.toContain(u.email);
    expect((await call('GET', `/api/portfolio/${u.profileName}`)).body.pixelGallery).toBe(true);
  });

  it('지운 사진의 액자는 공개 응답에서 빠지고, 비공개 포트폴리오면 404', async () => {
    const u = await signupAndLogin();
    const p1 = await createPhoto(u, { imageUrl: 'https://x/a.jpg' });
    const p2 = await createPhoto(u, { imageUrl: 'https://x/b.jpg' });
    const layout = room(p1, {
      walls: [{ x: 2, y: 0 }, { x: 5, y: 0 }],
      frames: [{ x: 2, y: 0, face: 'down', photoId: p1 }, { x: 5, y: 0, face: 'down', photoId: p2 }],
    });
    expect((await call('PUT', '/api/gallery/mine', { token: u.token, body: { layout, published: true } })).status).toBe(200);
    expect((await call('DELETE', `/api/photos/${p2}`, { token: u.token })).status).toBeLessThan(300);

    const g = await call('GET', `/api/portfolio/${u.profileName}/gallery`);
    expect(g.status).toBe(200);
    expect(g.body.layout.frames.map((f: any) => f.photoId)).toEqual([p1]);
    expect(g.body.photos.map((p: any) => p.id)).toEqual([p1]);

    expect((await call('PUT', `/api/auth/member/${u.id}/profile`, { token: u.token, body: { publicProfile: false } })).status).toBe(200);
    expect((await call('GET', `/api/portfolio/${u.profileName}/gallery`)).status).toBe(404);
    expect((await call('GET', `/api/portfolio/nobody-${uniq()}/gallery`)).status).toBe(404);
  });

  it('검사 — 남의 사진·벽 아닌 칸·앞자리 막힘·방 크기·캐릭터 범위·빈 전시장 공개', async () => {
    const u = await signupAndLogin();
    const other = await signupAndLogin();
    const mine = await createPhoto(u);
    const theirs = await createPhoto(other);
    const put = (body: unknown) => call('PUT', '/api/gallery/mine', { token: u.token, body });
    const msg = async (body: unknown) => {
      const r = await put(body);
      expect(r.status).toBe(400);
      return r.body.message;
    };

    expect(await msg({ layout: room(theirs) })).toBe('내 사진만 걸 수 있어요.');
    expect(await msg({ layout: room(mine, { frames: [{ x: 6, y: 6, face: 'down', photoId: mine }] }) })).toBe('액자는 벽에만 걸 수 있어요.');
    expect(await msg({ layout: room(mine, { frames: [{ x: 2, y: 0, face: 'up', photoId: mine }] }) })).toBe('액자 앞에 설 자리가 있어야 해요.');
    expect(await msg({ layout: room(mine, { grid: { w: 40, h: 8 } }) })).toBe('방 크기는 가로 8~32칸, 세로 8~24칸이에요.');
    expect(await msg({ layout: room(mine, { spawn: { x: 2, y: 0 } }) })).toBe('시작 자리는 벽이 아닌 칸이어야 해요.');
    expect(await msg({ layout: room(mine, { theme: 'lava' }) })).toBe('바닥 색이 올바르지 않아요.');
    expect(await msg({ avatar: { hair: 99 } })).toBe('캐릭터 모양이 올바르지 않아요.');
    expect(await msg({ published: 'yes' })).toBe('공개 여부가 올바르지 않아요.');
    expect(await msg({ layout: room(mine, { frames: [] }), published: true })).toBe('액자를 하나 이상 걸어야 공개할 수 있어요.');
    expect(await msg({ published: true })).toBe('액자를 하나 이상 걸어야 공개할 수 있어요.');

    // 실패한 요청은 아무것도 저장하지 않는다
    expect((await call('GET', '/api/gallery/mine', { token: u.token })).body).toMatchObject({ layout: null, published: false });

    // 배치를 지우면(null) 공개도 같이 꺼야 한다 — 공개 상태에서 null 배치는 400
    expect((await put({ layout: room(mine), published: true })).status).toBe(200);
    expect(await msg({ layout: null })).toBe('액자를 하나 이상 걸어야 공개할 수 있어요.');
    const off = await put({ layout: null, published: false });
    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ layout: null, published: false, photos: [] });
  });

  it('탈퇴하면 전시장 행도 지운다', async () => {
    const u = await signupAndLogin();
    const p = await createPhoto(u);
    expect((await call('PUT', '/api/gallery/mine', { token: u.token, body: { layout: room(p) } })).status).toBe(200);
    expect(await pixelGalleryRows(u.id)).toBe(1);
    expect((await call('DELETE', `/api/auth/member/${u.id}`, { token: u.token })).status).toBe(200);
    expect(await pixelGalleryRows(u.id)).toBe(0);
  });
});
