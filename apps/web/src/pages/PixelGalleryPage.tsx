import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { GalleryAvatar, GalleryPoint, PhotoResponse, PublicGallery } from '@happiness/api-contract';
import { COLORS } from '../constants/colors';
import { galleryApi } from '../services/galleryApi';
import { applyPageMeta } from '../utils/pageMeta';
import PhotoModal from '../components/photo/PhotoModal';
import PixelRoom, { type RoomController } from '../components/pixel/PixelRoom';
import { frameAt, npcSpot, partTiles, partitionsOf, readAvatar, readMyAvatar, readStamps, visibleWalls, writeMyAvatar, writeStamps } from '../components/pixel/galleryLogic';
import AvatarPreview from '../components/pixel/AvatarPreview';
import AvatarPicker, { avatarLabel } from '../components/pixel/AvatarPicker';
import BottomSheet from '../components/common/BottomSheet';
import { drawHappy } from '../components/pixel/pixelArt';
import { CheckMark } from '../components/common/SuccessCheck';

/**
 * 픽셀 전시장 둘러보기 (/portfolio/:profileName/gallery, 공개·Standalone) — DESIGN_PROMPT_pixel-gallery.md.
 * 방·캐릭터·걷기는 Phaser(PixelRoom, 이 화면에서만 내려받음), 막대·카드·미니맵·목록은 React.
 * 관람 도장은 이 기기에만(작가별 localStorage) — 서버에 남기지 않는다.
 */

const prefersReduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const introKey = (p: string) => `pixel_intro_seen_${p}`;
const BAR_H = 52;

function HappyFace({ size = 2 }: { size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    drawHappy(ctx, 0, 0, size);
  }, [size]);
  return <canvas ref={ref} width={12 * size} height={14 * size} aria-hidden="true" style={{ imageRendering: 'pixelated', flexShrink: 0 }} />;
}

function MiniMap({ data, pos, stamps }: { data: PublicGallery; pos: GalleryPoint | null; stamps: Set<number> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = data.layout.grid;
  const s = Math.max(2, Math.min(4, Math.floor(100 / Math.max(w, h))));
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w * s, h * s);
    // 바닥은 옅게, 바닥과 맞닿은 벽만 — 전시장 바깥은 비워 둬서 방 모양이 보이게
    const wallKeys = new Set(data.layout.walls.map(p => `${p.x},${p.y}`));
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (!wallKeys.has(`${x},${y}`)) ctx.fillRect(x * s, y * s, s, s);
      }
    }
    ctx.fillStyle = '#5A5A5A';
    visibleWalls(data.layout).forEach(p => ctx.fillRect(p.x * s, p.y * s, s, s));
    ctx.fillStyle = '#B8B4AA';
    partitionsOf(data.layout).forEach(part => partTiles(part).forEach(p => ctx.fillRect(p.x * s, p.y * s, s, s)));
    data.layout.frames.forEach(f => {
      ctx.fillStyle = stamps.has(f.photoId) ? '#7BE3A4' : '#E8D9B0';
      ctx.fillRect(f.x * s, f.y * s, s, s);
    });
    const me = pos ?? data.layout.spawn;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(me.x * s - 1, me.y * s - 1, s + 2, s + 2);
  }, [data, pos, stamps, w, h, s]);
  return (
    <canvas ref={ref} width={w * s} height={h * s} aria-hidden="true"
      style={{ position: 'absolute', top: 12, right: 12, borderRadius: 6, border: `1px solid ${COLORS.darkBorder}`, background: 'rgba(10,10,10,0.72)', imageRendering: 'pixelated', pointerEvents: 'none' }} />
  );
}

const card: React.CSSProperties = {
  position: 'absolute', left: 12, right: 12, bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
  margin: '0 auto', maxWidth: 420, background: COLORS.darkSurface, border: `1px solid ${COLORS.darkBorder}`,
  borderRadius: 16, padding: 16, color: COLORS.darkText, boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
};
const primaryBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.darkAccent, color: COLORS.darkOnAccent,
  fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.darkBorder}`, background: 'transparent', color: COLORS.darkText,
  fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
};

export default function PixelGalleryPage() {
  const { profileName = '' } = useParams();
  const [data, setData] = useState<PublicGallery | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notfound' | 'error'>('loading');
  const [view, setView] = useState<'room' | 'list'>('room');
  const [roomFailed, setRoomFailed] = useState(false);
  const [roomReady, setRoomReady] = useState(false);
  const [pos, setPos] = useState<GalleryPoint | null>(null);
  const [nearIdx, setNearIdx] = useState(-1);
  const [stampIds, setStampIds] = useState<number[]>([]);
  const [modalPhoto, setModalPhoto] = useState<PhotoResponse | null>(null);
  const [intro, setIntro] = useState(false);
  const [complete, setComplete] = useState<'none' | 'pending' | 'show' | 'done'>('none');
  const [myAvatar, setMyAvatar] = useState<GalleryAvatar | null>(() => readMyAvatar());
  const [charOpen, setCharOpen] = useState(false);
  const controllerRef = useRef<RoomController | null>(null);
  const reducedMotion = useMemo(prefersReduced, []);
  const touch = useMemo(isTouch, []);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    galleryApi.getPublic(profileName)
      .then(g => {
        if (!alive) return;
        setData(g);
        setStatus('ready');
        const owned = new Set(g.layout.frames.map(f => f.photoId));
        const saved = readStamps(profileName).filter(id => owned.has(id));
        setStampIds(saved);
        setComplete(saved.length > 0 && saved.length >= owned.size ? 'done' : 'none');
        try { setIntro(!localStorage.getItem(introKey(profileName))); } catch { setIntro(true); }
      })
      .catch(err => { if (alive) setStatus(err?.response?.status === 404 ? 'notfound' : 'error'); });
    return () => { alive = false; };
  }, [profileName]);

  useEffect(() => {
    if (!data) return undefined;
    return applyPageMeta({
      title: `${data.owner.name}의 픽셀 전시장 — Happiness`,
      description: `${data.owner.name}님의 사진을 작은 도트 방에서 걸어 다니며 감상해 보세요.`,
    });
  }, [data]);

  const photoById = useMemo(() => new Map((data?.photos ?? []).map(p => [p.id, p])), [data]);
  const photoUrls = useMemo(() => {
    const m: Record<number, string> = {};
    (data?.photos ?? []).forEach(p => { m[p.id] = p.thumbnailUrl || p.imageUrl; });
    return m;
  }, [data]);
  const layout = data?.layout ?? null;
  // 방문객이 고른 내 캐릭터(이 기기에 저장)가 있으면 그것으로, 없으면 작가가 정한 캐릭터로 걷는다
  const ownerAvatar = useMemo(() => readAvatar(data?.avatar), [data]);
  const avatar = myAvatar ?? ownerAvatar;
  const pickAvatar = useCallback((a: GalleryAvatar | null) => { setMyAvatar(a); writeMyAvatar(a); }, []);
  const npc = useMemo(() => (layout ? npcSpot(layout) : null), [layout]);
  // 걸린 순서대로, 같은 사진은 한 번만
  const orderedPhotos = useMemo(() => {
    const seen = new Set<number>();
    const out: PhotoResponse[] = [];
    (layout?.frames ?? []).forEach(f => {
      const p = photoById.get(f.photoId);
      if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); }
    });
    return out;
  }, [layout, photoById]);
  const stamps = useMemo(() => new Set(stampIds), [stampIds]);
  const total = orderedPhotos.length;
  const got = orderedPhotos.filter(p => stamps.has(p.id)).length;

  const openPhoto = useCallback((p: PhotoResponse | undefined) => {
    if (!p) return;
    setModalPhoto(p);
    setIntro(false);
    setStampIds(prev => {
      if (prev.includes(p.id)) return prev;
      const next = [...prev, p.id];
      writeStamps(profileName, next);
      return next;
    });
  }, [profileName]);

  // 마지막 도장은 사진을 닫은 뒤에 축하한다
  useEffect(() => {
    if (total > 0 && got >= total && complete === 'none') setComplete('pending');
  }, [got, total, complete]);
  useEffect(() => {
    if (!modalPhoto && complete === 'pending') setComplete('show');
  }, [modalPhoto, complete]);

  const dismissIntro = () => {
    setIntro(false);
    try { localStorage.setItem(introKey(profileName), '1'); } catch { /* 다음에 또 보여도 괜찮다 */ }
  };

  const onStep = useCallback((p: GalleryPoint) => { setPos(p); setNearIdx(-1); }, []);
  const onArrive = useCallback((p: GalleryPoint) => {
    setPos(p);
    if (layout) setNearIdx(frameAt(layout, p));
  }, [layout]);
  const onNpc = useCallback(() => setIntro(true), []);
  const onReady = useCallback(() => setRoomReady(true), []);
  const onError = useCallback(() => { setRoomFailed(true); setView('list'); }, []);

  const nearPhoto = layout && nearIdx >= 0 ? photoById.get(layout.frames[nearIdx]?.photoId) : undefined;

  // 방향키·WASD로 걷기, Enter로 앞 액자 보기
  useEffect(() => {
    if (view !== 'room' || status !== 'ready') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (modalPhoto || charOpen || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const dir: Record<string, [number, number]> = {
        ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
        w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0],
      };
      const d = dir[e.key];
      if (d) {
        e.preventDefault();
        if (intro) dismissIntro();
        controllerRef.current?.step(d[0], d[1]);
        return;
      }
      if (e.key === 'Enter' && nearPhoto && (!t || t === document.body)) {
        e.preventDefault();
        openPhoto(nearPhoto);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // dismissIntro는 매번 새로 만들어지지만 profileName만 읽는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, status, modalPhoto, charOpen, nearPhoto, openPhoto, intro]);

  const portfolioPath = `/portfolio/${encodeURIComponent(profileName)}`;

  if (status !== 'ready' || !data || !layout) {
    return (
      <div style={{ position: 'fixed', inset: 0, overflowY: 'auto', background: COLORS.darkBg, color: COLORS.darkText, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        {status === 'loading' ? (
          <p role="status" style={{ fontSize: 14, color: COLORS.darkTextSub }}>전시장 문을 여는 중…</p>
        ) : (
          <div style={{ textAlign: 'center', maxWidth: 320 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><HappyFace size={4} /></div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, wordBreak: 'keep-all' }}>
              {status === 'notfound' ? '아직 문을 열지 않은 전시장이에요' : '전시장을 불러오지 못했어요'}
            </h1>
            <p style={{ margin: '8px 0 20px', fontSize: 14, lineHeight: 1.6, color: COLORS.darkTextSub, wordBreak: 'keep-all' }}>
              {status === 'notfound' ? '작가가 전시장을 공개하면 여기서 볼 수 있어요.' : '잠시 후 다시 시도해 주세요.'}
            </p>
            <Link to={portfolioPath} style={{ ...primaryBtn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>포트폴리오로 가기</Link>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: COLORS.darkBg, color: COLORS.darkText }}>
      <header style={{
        position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2, background: COLORS.darkSurface, borderBottom: `1px solid ${COLORS.darkBorder}`,
        paddingTop: 'env(safe-area-inset-top, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)',
      }}>
        <div style={{ height: BAR_H, display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px 0 4px' }}>
          <Link to={portfolioPath} aria-label="포트폴리오로 돌아가기"
            style={{ minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: COLORS.darkText, textDecoration: 'none', fontSize: 20 }}>←</Link>
          <h1 style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {data.owner.name}의 전시장
          </h1>
          {view === 'room' && !roomFailed && (
            <button type="button" onClick={() => setCharOpen(true)} aria-label={`내 캐릭터 고르기 — 지금 ${avatarLabel(avatar)}`} title="내 캐릭터 고르기"
              style={{ ...ghostBtn, width: 40, minWidth: 40, minHeight: 40, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: 30, overflow: 'hidden' }}><AvatarPreview avatar={avatar} scale={2} /></span>
            </button>
          )}
          <span aria-label={`관람 도장 ${total}개 중 ${got}개`}
            style={{ fontSize: 13, fontWeight: 700, padding: '6px 10px', borderRadius: 999, background: COLORS.darkElevated, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            도장 {got}/{total}
          </span>
          {!roomFailed && (
            <button type="button" onClick={() => setView(v => (v === 'room' ? 'list' : 'room'))}
              style={{ ...ghostBtn, minHeight: 36, padding: '0 12px', fontSize: 13 }}>
              {view === 'room' ? '목록으로 보기' : '방으로 보기'}
            </button>
          )}
        </div>
      </header>

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: `calc(${BAR_H}px + env(safe-area-inset-top, 0px))` }}>
        {view === 'room' && !roomFailed && (
          <>
            <PixelRoom layout={layout} photoUrls={photoUrls} avatar={avatar} npc={npc} reducedMotion={reducedMotion}
              controllerRef={controllerRef} onStep={onStep} onArrive={onArrive} onNpc={onNpc} onReady={onReady} onError={onError} />
            {!roomReady && (
              <p role="status" style={{ position: 'absolute', inset: 0, margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: COLORS.darkTextSub }}>
                전시장 문을 여는 중…
              </p>
            )}
            {roomReady && <MiniMap data={data} pos={pos} stamps={stamps} />}
            {roomReady && <span className="sr-only">바닥을 누르거나 방향키로 걸어 다녀요. 액자 앞에 서면 아래에 사진 카드가 나와요. 같은 사진은 목록으로 보기에서도 볼 수 있어요.</span>}

            {roomReady && intro && (
              <section aria-label="해피의 안내" style={card}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <HappyFace size={3} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>어서 오세요, 해피예요!</p>
                    <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: 1.6, color: COLORS.darkTextSub, wordBreak: 'keep-all' }}>
                      {touch ? '바닥을 누르면 그쪽으로 걸어가요.' : '바닥을 누르거나 방향키로 걸어 다녀요.'} 액자 앞에 서면 사진을 크게 볼 수 있어요.
                      {total > 0 ? ` 사진 ${total}장을 모두 보고 도장을 모아 보세요.` : ''}
                    </p>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                  <button type="button" style={primaryBtn} onClick={dismissIntro}>둘러보기 시작</button>
                </div>
              </section>
            )}

            {roomReady && !intro && complete !== 'show' && nearPhoto && (
              <section aria-label="앞에 있는 사진" style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, padding: 12 }}>
                <img src={nearPhoto.thumbnailUrl || nearPhoto.imageUrl} alt="" width={56} height={56}
                  style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flexShrink: 0, background: COLORS.darkElevated }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {nearPhoto.title || '제목 없는 사진'}
                  </p>
                  <p style={{ margin: '2px 0 0', fontSize: 13, color: COLORS.darkTextSub }}>
                    {stamps.has(nearPhoto.id) ? '도장 받은 사진' : '처음 보는 사진'}{touch ? '' : ' · Enter로 보기'}
                  </p>
                </div>
                <button type="button" style={primaryBtn} onClick={() => openPhoto(nearPhoto)}>크게 보기</button>
              </section>
            )}
          </>
        )}

        {view === 'list' && (
          <div style={{ position: 'absolute', inset: 0, overflowY: 'auto', padding: '20px 16px calc(32px + env(safe-area-inset-bottom, 0px))' }}>
            <div style={{ maxWidth: 960, margin: '0 auto' }}>
              {roomFailed && (
                <p role="status" style={{ margin: '0 0 16px', padding: '10px 12px', borderRadius: 10, background: COLORS.darkElevated, fontSize: 13, color: COLORS.darkTextSub }}>
                  이 기기에서는 방을 열지 못해 목록으로 보여 드려요.
                </p>
              )}
              <p style={{ margin: '0 0 12px', fontSize: 13, color: COLORS.darkTextSub }}>벽에 걸린 순서대로 보여요 · {total}장</p>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                {orderedPhotos.map(p => (
                  <li key={p.id}>
                    <button type="button" onClick={() => openPhoto(p)}
                      style={{ display: 'block', width: '100%', padding: 0, border: 'none', background: 'none', color: 'inherit', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                      <span style={{ position: 'relative', display: 'block', aspectRatio: '1', borderRadius: 10, overflow: 'hidden', background: COLORS.darkElevated }}>
                        <img src={p.thumbnailUrl || p.imageUrl} alt={p.title || '사진'} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        {stamps.has(p.id) && (
                          <span style={{ position: 'absolute', top: 6, right: 6, fontSize: 11, fontWeight: 700, padding: '3px 7px', borderRadius: 999, background: 'rgba(10,10,10,0.78)', color: COLORS.darkText }}>도장 ✓</span>
                        )}
                      </span>
                      <span style={{ display: 'block', marginTop: 6, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title || '제목 없는 사진'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {complete === 'show' && !modalPhoto && (
          <section aria-label="관람 완료" role="status" style={{ ...card, textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}><CheckMark size={44} color={COLORS.success} /></div>
            <p style={{ margin: '10px 0 0', fontSize: 17, fontWeight: 800 }}>관람 완료!</p>
            <p style={{ margin: '6px 0 14px', fontSize: 14, color: COLORS.darkTextSub, wordBreak: 'keep-all' }}>
              {data.owner.name}님의 사진 {total}장을 모두 보고 도장을 다 모았어요.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link to={portfolioPath} style={{ ...primaryBtn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>포트폴리오 보기</Link>
              <button type="button" style={ghostBtn} onClick={() => setComplete('done')}>계속 둘러보기</button>
            </div>
          </section>
        )}
      </div>

      {modalPhoto && <PhotoModal photo={modalPhoto} onClose={() => setModalPhoto(null)} />}
      {charOpen && (
        <BottomSheet title="내 캐릭터 고르기" onClose={() => setCharOpen(false)} maxWidth={460}
          footer={myAvatar ? (
            <div style={{ padding: '10px 20px 16px', borderTop: `1px solid ${COLORS.border}` }}>
              <button type="button" onClick={() => pickAvatar(null)}
                style={{ width: '100%', minHeight: 44, borderRadius: 12, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                작가가 정한 캐릭터로 돌아가기
              </button>
            </div>
          ) : undefined}>
          <div style={{ padding: '8px 20px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 14, marginBottom: 16, borderRadius: 14, background: COLORS.darkBg }}>
              <AvatarPreview avatar={avatar} scale={5} label={`지금 캐릭터: ${avatarLabel(avatar)}`} />
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: COLORS.darkTextSub, wordBreak: 'keep-all' }}>
                고르면 바로 바뀌어요. 이 기기에 기억해 두고 다른 전시장에서도 같은 캐릭터로 걸어요.
              </p>
            </div>
            <AvatarPicker avatar={avatar} onChange={pickAvatar} />
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
