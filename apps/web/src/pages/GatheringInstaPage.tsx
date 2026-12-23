import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { BestPhoto, InstagramCandidate, PhotoCredits } from '@happiness/api-contract';
import { COLORS } from '../constants/colors';
import gatheringApi from '../services/gatheringApi';
import { useAuth } from '../contexts/AuthContext';
import { buildCaption, cleanHandle } from '../utils/instaCaption';
import { refusedPhotoIds } from '../utils/photoCredits';
import { toast } from '../utils/toast';
import { apiErrorMessage } from '../utils/errorMessage';

/**
 * 인스타 게시물 도우미 — 해피 AI 비서 C안(DESIGN_PROMPT_happy-chat.md).
 * 출사 사진을 베스트 포토 순서로 최대 10장 고르고, 캡션·태그를 규칙으로 채운다(모델 호출 없음).
 * 게시는 사람이 인스타 앱에서 한다 — 여기서는 사진 공유·저장과 캡션 복사까지.
 * 사진·태그 정리(`/gatherings/:id/credits`)에서 "올리지 말아 주세요"가 나온 사진은 고를 목록에서 뺀다.
 */
const MAX_PICK = 10;

interface Info { title: string; location: string; startDateTime: string | null; hashtags: string | null; shootTheme: string | null }

export default function GatheringInstaPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [info, setInfo] = useState<Info | null>(null);
  const [photos, setPhotos] = useState<BestPhoto[]>([]);
  const [people, setPeople] = useState<InstagramCandidate[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<number[]>([]);
  const [tagOn, setTagOn] = useState<Record<number, boolean>>({});
  const [caption, setCaption] = useState('');
  const [edited, setEdited] = useState(false);
  const [working, setWorking] = useState(false);
  const [hiddenCount, setHiddenCount] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [g, best, cands, credits] = await Promise.all([
          gatheringApi.getDetail(id!), gatheringApi.getBest(id!), gatheringApi.getInstagramCandidates(id!),
          // 정리 기록이 없거나 아직 못 쓰는 서버여도 글 만들기는 된다
          gatheringApi.getPhotoCredits(id!).catch(() => null as PhotoCredits | null),
        ]);
        if (!alive) return;
        setInfo({ title: g.title, location: g.location, startDateTime: g.startDateTime, hashtags: g.hashtags, shootTheme: g.shootTheme });
        const refused = refusedPhotoIds(credits);
        const usable = best.photos.filter((p) => !refused.has(p.photoId));
        setHiddenCount(best.photos.length - usable.length);
        setPhotos(usable);
        setPicked(usable.slice(0, Math.min(MAX_PICK, usable.length)).map((p) => p.photoId));
        const withId = cands.filter((c) => cleanHandle(c.instagramId));
        setPeople(withId);
        setTagOn(Object.fromEntries(withId.map((c) => [c.memberId, true])));
      } catch (err) {
        if (alive) setError(apiErrorMessage(err, '사진을 불러오지 못했어요.'));
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [id]);

  const handleOf = useMemo(() => {
    const m = new Map<number, string | null>(people.map((p) => [p.memberId, cleanHandle(p.instagramId)]));
    if (user?.id) m.set(user.id, cleanHandle(user.instagramId));
    return m;
  }, [people, user]);

  const chosen = picked.map((pid) => photos.find((p) => p.photoId === pid)).filter((p): p is BestPhoto => !!p);
  const othersPhotos = chosen.some((p) => p.memberId !== user?.id);

  const draft = useMemo(() => info ? buildCaption({
    ...info,
    tags: people.filter((p) => tagOn[p.memberId]).map((p) => p.instagramId || ''),
    credits: chosen.map((p) => handleOf.get(p.memberId) ?? null),
  }) : '', [info, people, tagOn, chosen, handleOf]);

  // 고친 적이 없으면 고른 사진·태그에 맞춰 캡션을 다시 채운다
  useEffect(() => { if (!edited) setCaption(draft); }, [draft, edited]);

  const toggle = (pid: number) => {
    setPicked((list) => {
      if (list.includes(pid)) return list.filter((x) => x !== pid);
      if (list.length >= MAX_PICK) { toast(`사진은 ${MAX_PICK}장까지 고를 수 있어요.`); return list; }
      return [...list, pid];
    });
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(caption); toast('캡션을 복사했어요. 인스타 앱에 붙여 넣어 주세요.'); }
    catch { toast('복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요.', { kind: 'error' }); }
  };

  const files = async () => Promise.all(chosen.map(async (p, i) => {
    const r = await fetch(p.imageUrl, { mode: 'cors' });
    if (!r.ok) throw new Error(String(r.status));
    const b = await r.blob();
    const ext = b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([b], `happiness-${id}-${i + 1}.${ext}`, { type: b.type || 'image/jpeg' });
  }));

  const share = async () => {
    if (!chosen.length) { toast('올릴 사진을 골라 주세요.'); return; }
    setWorking(true);
    try {
      const list = await files();
      try { await navigator.clipboard.writeText(caption); } catch { /* 공유 시트가 글을 받지 않을 때를 대비한 복사 — 실패해도 공유는 한다 */ }
      if (navigator.canShare && navigator.canShare({ files: list })) {
        await navigator.share({ files: list, text: caption });
      } else {
        for (const f of list) {
          const url = URL.createObjectURL(f);
          const a = document.createElement('a');
          a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        }
        toast(`사진 ${list.length}장을 저장하고 캡션을 복사했어요.`);
      }
      gatheringApi.logInstagramShare(id!, {
        template: 'PHOTO_TEXT', captionText: null, gatheringPostId: null,
        taggedMemberIds: people.filter((p) => tagOn[p.memberId]).map((p) => p.memberId),
      }).catch(() => undefined);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      toast('사진을 받지 못했어요. 잠시 후 다시 해 주세요.', { kind: 'error' });
    } finally { setWorking(false); }
  };

  return (
    <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg, paddingBottom: 'calc(96px + env(safe-area-inset-bottom, 0px))' }}>
      <style>{`.gi-btn:focus-visible, .gi-ph:focus-visible, .gi-chip:focus-visible, .gi-in:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }`}</style>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', paddingTop: 'calc(10px + env(safe-area-inset-top, 0px))', background: COLORS.surface, borderBottom: `1px solid ${COLORS.border}` }}>
        <button type="button" className="gi-btn" aria-label="뒤로" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(`/gatherings/${id}`))} style={iconBtn}>‹</button>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: COLORS.text }}>인스타 글 만들기</h1>
          {info && <p style={{ margin: 0, fontSize: 12, color: COLORS.textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{info.title}</p>}
        </div>
      </header>

      <main style={{ maxWidth: 640, margin: '0 auto', padding: 16 }}>
        {loading && <div aria-busy="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
          {Array.from({ length: 6 }).map((_, i) => <div key={i} style={{ aspectRatio: '1', borderRadius: 8, background: COLORS.fill }} />)}
        </div>}
        {!loading && error && (
          <div role="alert" style={card}>
            <p style={{ margin: 0, fontSize: 15, color: COLORS.text }}>{error}</p>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: COLORS.textSecondary }}>출사에 참여한 사람만 글을 만들 수 있어요.</p>
            <Link to={`/gatherings/${id}`} style={{ display: 'inline-block', marginTop: 10, fontSize: 14, color: COLORS.text, fontWeight: 700 }}>모임으로 가기</Link>
          </div>
        )}
        {!loading && !error && photos.length === 0 && (
          <div style={card}>
            <p style={{ margin: 0, fontSize: 15, color: COLORS.text }}>아직 올라온 사진이 없어요.</p>
            <Link to={`/gatherings/${id}?tab=story`} style={{ display: 'inline-block', marginTop: 10, fontSize: 14, color: COLORS.text, fontWeight: 700 }}>피드에 사진 올리기</Link>
          </div>
        )}
        {!loading && !error && photos.length > 0 && (
          <>
            <h2 style={h2}>사진 고르기 <span style={{ fontWeight: 500, color: COLORS.textMuted }}>· 베스트 포토 순, {picked.length}/{MAX_PICK}장</span></h2>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
              {photos.map((p) => {
                const n = picked.indexOf(p.photoId);
                return (
                  <li key={p.photoId}>
                    <button type="button" className="gi-ph" aria-pressed={n >= 0}
                      aria-label={`사진${p.votes ? ` 베스트 ${p.votes}표` : ''}${n >= 0 ? `, ${n + 1}번째로 올림` : ''}`}
                      onClick={() => toggle(p.photoId)}
                      style={{ position: 'relative', display: 'block', width: '100%', aspectRatio: '1', padding: 0, border: 'none', borderRadius: 8, overflow: 'hidden', cursor: 'pointer', background: COLORS.fill }}>
                      <img src={p.imageUrl} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: n >= 0 ? 1 : 0.45, transition: 'opacity .15s' }} />
                      <span aria-hidden="true" style={{
                        position: 'absolute', top: 6, right: 6, minWidth: 24, height: 24, borderRadius: 12, padding: '0 6px', boxSizing: 'border-box',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800,
                        background: n >= 0 ? COLORS.text : 'rgba(0,0,0,0.35)', color: COLORS.surface, border: `2px solid ${COLORS.surface}`,
                      }}>{n >= 0 ? n + 1 : ''}</span>
                      {p.votes > 0 && <span aria-hidden="true" style={{ position: 'absolute', left: 6, bottom: 6, fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 999, background: 'rgba(0,0,0,0.6)', color: '#fff' }}>베스트 {p.votes}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {othersPhotos && <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textSecondary }}>다른 사람이 찍은 사진은 올리기 전에 찍은 사람에게 먼저 물어봐 주세요.</p>}
            {hiddenCount > 0 && <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textSecondary }}>올리지 말아 달라는 사진 {hiddenCount}장은 뺐어요.</p>}
            <Link to={`/gatherings/${id}/credits`} style={{ display: 'inline-block', marginTop: 8, fontSize: 13, fontWeight: 700, color: COLORS.text }}>사진에 누가 나왔는지 정리하기 ›</Link>

            {people.length > 0 && (
              <>
                <h2 style={h2}>함께한 사람 태그 <span style={{ fontWeight: 500, color: COLORS.textMuted }}>· 인스타 아이디를 등록한 참여자</span></h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {people.map((p) => {
                    const on = !!tagOn[p.memberId];
                    return (
                      <button key={p.memberId} type="button" className="gi-chip" aria-pressed={on} onClick={() => setTagOn({ ...tagOn, [p.memberId]: !on })}
                        style={{ minHeight: 34, padding: '0 12px', borderRadius: 999, border: `1px solid ${on ? COLORS.text : COLORS.border}`, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                          background: on ? COLORS.text : COLORS.surface, color: on ? COLORS.surface : COLORS.textSecondary }}>
                        @{cleanHandle(p.instagramId)}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <h2 style={h2}><label htmlFor="gi-caption">캡션</label></h2>
              {edited && <button type="button" className="gi-btn" onClick={() => { setEdited(false); setCaption(draft); }} style={linkBtn}>해피 초안으로</button>}
            </div>
            <textarea id="gi-caption" className="gi-in" value={caption} maxLength={2200} rows={9}
              onChange={(e) => { setEdited(true); setCaption(e.target.value); }}
              style={{ width: '100%', boxSizing: 'border-box', padding: 12, borderRadius: 12, border: `1px solid ${COLORS.border}`, fontSize: 15, lineHeight: 1.5, color: COLORS.text, background: COLORS.surface, resize: 'vertical', fontFamily: 'inherit' }} />
            <p style={{ margin: '4px 0 0', fontSize: 12, color: COLORS.textMuted }}>이름은 넣지 않고 인스타 아이디만 적었어요. 게시는 인스타 앱에서 직접 해 주세요.</p>
          </>
        )}
      </main>

      {!loading && !error && photos.length > 0 && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, background: COLORS.surface, borderTop: `1px solid ${COLORS.border}`, padding: '10px 16px', paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))' }}>
          <div style={{ maxWidth: 640, margin: '0 auto', display: 'flex', gap: 8 }}>
            <button type="button" className="gi-btn" onClick={share} disabled={working || !chosen.length} style={{ ...primaryBtn, flex: 1, opacity: working || !chosen.length ? 0.6 : 1 }}>
              {working ? '사진 준비 중' : '사진 저장하고 캡션 복사'}
            </button>
            <button type="button" className="gi-btn" onClick={copy} style={ghostBtn}>캡션만 복사</button>
          </div>
        </div>
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  width: 40, height: 40, borderRadius: '50%', border: 'none', background: 'transparent', color: COLORS.text, fontSize: 28, lineHeight: 1, cursor: 'pointer', flexShrink: 0,
};
const card: React.CSSProperties = { padding: 16, borderRadius: 16, border: `1px solid ${COLORS.border}`, background: COLORS.surface };
const h2: React.CSSProperties = { margin: '20px 0 8px', fontSize: 15, fontWeight: 800, color: COLORS.text };
const primaryBtn: React.CSSProperties = {
  minHeight: 48, padding: '0 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: COLORS.surface, fontSize: 15, fontWeight: 700, cursor: 'pointer',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 48, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text, fontSize: 14, fontWeight: 600, cursor: 'pointer', flexShrink: 0,
};
const linkBtn: React.CSSProperties = { border: 'none', background: 'none', padding: 4, fontSize: 13, color: COLORS.textSecondary, textDecoration: 'underline', cursor: 'pointer' };

