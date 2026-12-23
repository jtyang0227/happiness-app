import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, photoSaleRows, pixelGalleryRows } from './db.js';
import { LOCAL_DATE_TIME, call, createPhoto, signupAndLogin, uniq } from './helpers.js';

afterAll(closeDb);

/** 노들 전시장 2(26×18칸, ㄱ자) — 위쪽 기본 벽에 액자 하나, 가벽 하나(액자 하나 더) */
const room = (photoId: number, extra: Record<string, unknown> = {}) => ({
  room: 'hall2',
  grid: { w: 3, h: 3 },
  theme: 'mint',
  walls: [{ x: 9, y: 9 }],
  partitions: [{ x: 5, y: 5, dir: 'h', memo: '버림' }],
  frames: [{ x: 2, y: 0, face: 'down', photoId, memo: '버림' }],
  spawn: { x: 14, y: 14 },
  unknown: true,
  ...extra,
});

/** 둘레 칸 수 — 기본 벽은 서버가 전시장에서 만든다 */
/** 기본 벽 칸 수(바닥이 아닌 모든 칸) — 웹 galleryLogic.test.ts·Rust hall_sizes와 같은 숫자 */
const WALLS = { hall1: 278, hall2: 173 };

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
    const { walls, ...rest } = s.body.layout;
    expect(rest).toEqual({
      version: 2,
      room: 'hall2',
      grid: { w: 26, h: 18 },
      theme: 'mint',
      partitions: [{ x: 5, y: 5, dir: 'h' }],
      frames: [{ x: 2, y: 0, face: 'down', photoId: p1 }],
      spawn: { x: 14, y: 14 },
    });
    // 보낸 벽(9,9)은 버리고 전시장 둘레를 기본 벽으로
    expect(walls).toHaveLength(WALLS.hall2);
    expect(walls).toContainEqual({ x: 0, y: 0 });
    expect(walls).toContainEqual({ x: 4, y: 12 });    // ㄱ자 — 왼쪽 아래는 전시장 바깥
    expect(walls).toContainEqual({ x: 12, y: 9 });    // 기둥
    expect(walls).toContainEqual({ x: 17, y: 11 });   // 고정 벽
    expect(walls).not.toContainEqual({ x: 9, y: 9 });
    expect(s.body.avatar).toEqual({ kind: 0, fur: 0, hair: 2, hairColor: 0, skin: 1, outfit: 0, outfitColor: 0 });
    expect(s.body.published).toBe(false);
    expect(s.body.updatedAt).toMatch(LOCAL_DATE_TIME);
    expect(s.body.photos.map((p: any) => p.id)).toEqual([p1]);
    expect((await call('GET', '/api/gallery/mine', { token: u.token })).body).toEqual(s.body);

    // 캐릭터만 보내면 캐릭터만 바뀐다 — 작은 동물(kind 1~12)은 털 색(fur)·목도리 색(outfitColor)
    const animal = await call('PUT', '/api/gallery/mine', { token: u.token, body: { avatar: { kind: 12, fur: 7, outfitColor: 3 } } });
    expect(animal.status).toBe(200);
    expect(animal.body.avatar).toEqual({ kind: 12, fur: 7, hair: 0, hairColor: 0, skin: 0, outfit: 0, outfitColor: 3 });
    expect(animal.body.layout).toEqual(s.body.layout);
    await call('PUT', '/api/gallery/mine', { token: u.token, body: { avatar: s.body.avatar } });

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
    expect(g.body.owner).toEqual({ name: '테스터', profileName: u.profileName, avatarUrl: null, instagramId: null });
    expect(g.body.layout.frames).toEqual([{ x: 2, y: 0, face: 'down', photoId: p1 }]);
    expect(g.body.photos).toHaveLength(1);
    expect(g.body.photos[0]).toMatchObject({ id: p1, imageUrl: 'https://x/g1.jpg', memberName: '테스터' });
    expect(JSON.stringify(g.body)).not.toContain(u.email);
    expect((await call('GET', `/api/portfolio/${u.profileName}`)).body.pixelGallery).toBe(true);
  });

  it('기본 그림 액자(photoId 0)는 저장되고 공개 응답에도 남지만, 기본 그림만으로는 공개할 수 없다', async () => {
    const u = await signupAndLogin();
    const p1 = await createPhoto(u, { imageUrl: 'https://x/a.jpg' });
    const blank = { x: 6, y: 5, face: 'up', photoId: 0 };
    const only = await call('PUT', '/api/gallery/mine', { token: u.token, body: { layout: room(p1, { frames: [blank] }) } });
    expect(only.status).toBe(200);
    expect(only.body.layout.frames).toEqual([blank]);
    expect(only.body.photos).toEqual([]);
    const open = await call('PUT', '/api/gallery/mine', { token: u.token, body: { published: true } });
    expect(open.status).toBe(400);
    expect(open.body.message).toBe('내 사진을 한 장 이상 걸어야 공개할 수 있어요.');

    const layout = room(p1, { frames: [{ x: 2, y: 0, face: 'down', photoId: p1 }, blank] });
    expect((await call('PUT', '/api/gallery/mine', { token: u.token, body: { layout, published: true } })).status).toBe(200);
    const g = await call('GET', `/api/portfolio/${u.profileName}/gallery`);
    expect(g.status).toBe(200);
    expect(g.body.layout.frames.map((f: any) => f.photoId)).toEqual([p1, 0]);
    expect(g.body.photos.map((p: any) => p.id)).toEqual([p1]);

    const bad = await call('PUT', '/api/gallery/mine', { token: u.token, body: { layout: room(p1, { frames: [{ ...blank, photoId: -1 }] }) } });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toBe('액자에 걸 사진을 골라 주세요.');
  });

  it('판매 정보 — 주인만 적고, 열어 둔 전시장에서만 보이고, 비우거나 사진을 지우면 사라진다', async () => {
    const u = await signupAndLogin();
    const other = await signupAndLogin();
    const p1 = await createPhoto(u, { imageUrl: 'https://x/a.jpg' });
    const p2 = await createPhoto(u, { imageUrl: 'https://x/b.jpg' });
    const sale = `/api/photos/${p1}/sale`;
    const put = (body: unknown, token = u.token) => call('PUT', sale, { token, body });

    expect((await call('GET', sale)).status).toBe(401);
    expect((await call('GET', sale, { token: other.token })).status).toBe(403);
    expect((await put({ price: 1 }, other.token)).status).toBe(403);
    expect((await call('PUT', '/api/photos/999999999/sale', { token: u.token, body: { price: 1 } })).status).toBe(404);
    expect((await call('GET', sale, { token: u.token })).body).toEqual({ data: { price: null, sold: false, size: null }, status: 'success' });

    const saved = await put({ price: 250000, sold: false, size: ' <b>50×70cm</b> ' });
    expect(saved.status).toBe(200);
    expect(saved.body.data).toEqual({ price: 250000, sold: false, size: '50×70cm' });
    for (const bad of [{ price: -1 }, { price: 1_000_000_000 }, { price: '25만원' }, { sold: 'y' }, { size: '가'.repeat(31) }]) {
      const res = await put(bad);
      expect(res.status).toBe(400);
      expect(res.body.message).toBeTruthy();
    }
    expect((await call('GET', sale, { token: u.token })).body.data).toEqual(saved.body.data);

    // 사진 상세에는 없고, 전시장을 열었을 때 적은 사진에만 붙는다
    expect((await call('GET', `/api/photos/${p1}`)).body.data).not.toHaveProperty('sale');
    const layout = room(p1, { frames: [{ x: 2, y: 0, face: 'down', photoId: p1 }, { x: 6, y: 5, face: 'up', photoId: p2 }] });
    expect((await call('PUT', '/api/gallery/mine', { token: u.token, body: { layout, published: true } })).status).toBe(200);
    const shown = async () => (await call('GET', `/api/portfolio/${u.profileName}/gallery`)).body.photos;
    let photos = await shown();
    expect(photos[0].sale).toEqual(saved.body.data);
    expect(photos[1]).not.toHaveProperty('sale');
    // 내 전시장을 불러올 때도 같이 온다(다른 기기에서 이어 꾸미기)
    const mine = (await call('GET', '/api/gallery/mine', { token: u.token })).body.photos;
    expect(mine[0].sale).toEqual(saved.body.data);
    expect(mine[1]).not.toHaveProperty('sale');

    // 모두 비우면 지운다. 사진을 지우면 판매 정보도 함께 지워진다
    expect((await put({ price: null, sold: false, size: '' })).body.data).toEqual({ price: null, sold: false, size: null });
    photos = await shown();
    expect(photos[0]).not.toHaveProperty('sale');
    expect((await put({ price: 90000, sold: true })).status).toBe(200);
    expect((await call('DELETE', `/api/photos/${p1}`, { token: u.token })).status).toBeLessThan(300);
    expect(await photoSaleRows(p1)).toBe(0);
  });

  it('지운 사진의 액자는 공개 응답에서 빠지고, 비공개 포트폴리오면 404', async () => {
    const u = await signupAndLogin();
    const p1 = await createPhoto(u, { imageUrl: 'https://x/a.jpg' });
    const p2 = await createPhoto(u, { imageUrl: 'https://x/b.jpg' });
    const layout = room(p1, {
      // 두 번째 액자는 가벽(5,5)~(6,5) 위쪽 면에
      frames: [{ x: 2, y: 0, face: 'down', photoId: p1 }, { x: 6, y: 5, face: 'up', photoId: p2 }],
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
    expect(await msg({ layout: room(mine, { room: undefined }) })).toBe('전시장을 골라 주세요.');
    expect(await msg({ layout: room(mine, { room: 'hall9' }) })).toBe('전시장을 골라 주세요.');
    expect(await msg({ layout: room(mine, { frames: [{ x: 6, y: 7, face: 'down', photoId: mine }] }) })).toBe('액자는 벽이나 가벽에만 걸 수 있어요.');
    expect(await msg({ layout: room(mine, { frames: [{ x: 14, y: 15, face: 'up', photoId: mine }] }) })).toBe('출입문에는 액자를 걸 수 없어요.');
    expect(await msg({ layout: room(mine, { frames: [{ x: 2, y: 0, face: 'up', photoId: mine }] }) })).toBe('액자 앞에 설 자리가 있어야 해요.');
    expect(await msg({ layout: room(mine, { partitions: [{ x: 24, y: 4, dir: 'h' }] }) })).toBe('가벽은 전시장 벽 안쪽 빈 칸에만 놓을 수 있어요.');
    expect(await msg({ layout: room(mine, { partitions: [{ x: 4, y: 12, dir: 'h' }] }) })).toBe('가벽은 전시장 벽 안쪽 빈 칸에만 놓을 수 있어요.');
    expect(await msg({ layout: room(mine, { partitions: [{ x: 5, y: 5, dir: 'h' }, { x: 6, y: 4, dir: 'v' }] }) })).toBe('가벽끼리 겹칠 수 없어요.');
    expect(await msg({ layout: room(mine, { partitions: [{ x: 5, y: 5, dir: 'x' }] }) })).toBe('가벽 방향이 올바르지 않아요.');
    const nine = Array.from({ length: 9 }, (_, i) => ({ x: 2 + i * 2, y: 3, dir: 'h' }));
    expect(await msg({ layout: room(mine, { partitions: nine }) })).toBe('가벽은 8개까지 놓을 수 있어요.');
    expect(await msg({ layout: room(mine, { spawn: { x: 5, y: 5 } }) })).toBe('시작 자리는 벽이 아닌 칸이어야 해요.');
    expect(await msg({ layout: room(mine, { spawn: { x: 30, y: 5 } }) })).toBe('시작 자리 위치가 전시장 밖이에요.');
    expect(await msg({ layout: room(mine, { theme: 'lava' }) })).toBe('바닥 색이 올바르지 않아요.');
    expect(await msg({ avatar: { hair: 99 } })).toBe('캐릭터 모양이 올바르지 않아요.');
    expect(await msg({ avatar: { kind: 13 } })).toBe('캐릭터 모양이 올바르지 않아요.');
    expect(await msg({ avatar: { kind: 1, fur: 8 } })).toBe('캐릭터 모양이 올바르지 않아요.');
    expect(await msg({ published: 'yes' })).toBe('공개 여부가 올바르지 않아요.');
    expect(await msg({ layout: room(mine, { frames: [] }), published: true })).toBe('내 사진을 한 장 이상 걸어야 공개할 수 있어요.');
    expect(await msg({ published: true })).toBe('내 사진을 한 장 이상 걸어야 공개할 수 있어요.');

    // 전시장 1은 26×30칸, 가벽 14개까지 — 위쪽 넓은 방에 두 줄(5+5), 아래쪽에 한 줄(4)
    const rows = [[4, 5], [6, 5], [24, 4]].flatMap(([y, n]) => Array.from({ length: n }, (_, i) => ({ x: 1 + i * 3, y, dir: 'h' })));
    const big = await put({ layout: room(mine, { room: 'hall1', spawn: { x: 10, y: 26 }, partitions: rows }) });
    expect(big.status).toBe(200);
    expect(big.body.layout.grid).toEqual({ w: 26, h: 30 });
    expect(big.body.layout.walls).toHaveLength(WALLS.hall1);
    expect(big.body.layout.partitions).toHaveLength(14);
    expect((await put({ layout: null })).status).toBe(200);

    // 실패한 요청은 아무것도 저장하지 않는다
    expect((await call('GET', '/api/gallery/mine', { token: u.token })).body).toMatchObject({ layout: null, published: false });

    // 배치를 지우면(null) 공개도 같이 꺼야 한다 — 공개 상태에서 null 배치는 400
    expect((await put({ layout: room(mine), published: true })).status).toBe(200);
    expect(await msg({ layout: null })).toBe('내 사진을 한 장 이상 걸어야 공개할 수 있어요.');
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
