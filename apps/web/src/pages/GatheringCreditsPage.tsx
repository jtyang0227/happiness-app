// 출사 뒤 사진·태그 정리(A안 "해피가 한 장씩 묻기") — DESIGN_PROMPTS/design/DESIGN_PROMPT_outing-photo-credits.md
// ① 나를 찍은 사진 허락 → ② 내가 올린 사진마다 "누가 나왔나" → ③ 인스타 꾸러미(사진 저장·글 복사·인스타 열기).
// 인스타그램에는 아무것도 보내지 않는다 — 올리는 건 본인이 한다.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PhotoCredits } from '@happiness/api-contract';
import { COLORS } from '../constants/colors';
import Button from '../components/common/Button';
import gatheringApi from '../services/gatheringApi';
import useAuthStore from '../store/authStore';
import { apiErrorMessage } from '../utils/errorMessage';
import { toast } from '../utils/toast';
import { buildKit, doneKey, loadDone, pendingAboutMe, roleLabel, untaggedPhotoIds } from '../utils/photoCredits';

const card: React.CSSProperties = {
  background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 18, marginBottom: 16,
};
const h2: React.CSSProperties = { fontSize: 17, fontWeight: 700, color: COLORS.text, margin: '0 0 4px' };
const sub: React.CSSProperties = { fontSize: 14, color: COLORS.textSecondary, margin: '0 0 14px', lineHeight: 1.5 };
const thumb: React.CSSProperties = { width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 10, display: 'block', background: COLORS.fill };


function Chip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="credits-chip" style={{
      minHeight: 40, padding: '8px 14px', borderRadius: 999, fontSize: 14, fontWeight: on ? 700 : 500, cursor: 'pointer',
      border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : COLORS.surface,
      color: on ? '#fff' : COLORS.text,
    }}>{on ? '✓ ' : ''}{label}</button>
  );
}

export default function GatheringCreditsPage() {
  const { id = '' } = useParams();
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState<PhotoCredits | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Set<number>>(() => (user ? loadDone(id, user.id) : new Set()));
  const [editing, setEditing] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [caption, setCaption] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await gatheringApi.getPhotoCredits(id));
      setError('');
    } catch (e: any) {
      setError(e?.response?.status === 403 ? '참여 확정된 회원만 사진을 정리할 수 있어요.' : apiErrorMessage(e, '사진 정보를 불러오지 못했어요.'));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const todo = useMemo(() => (data ? untaggedPhotoIds(data, done) : []), [data, done]);
  const current = editing ?? todo[0] ?? null;
  const currentPhoto = data?.myPhotos.find((p) => p.photoId === current) || null;
  useEffect(() => {
    setPicked(currentPhoto ? currentPhoto.people.map((p) => p.memberId) : []);
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  const kit = useMemo(() => (data && user ? buildKit(data, user.id, done) : null), [data, user, done]);
  const pending = data ? pendingAboutMe(data) : [];
  const nameOf = (mid: number) => data?.participants.find((p) => p.memberId === mid)?.name || '회원';
  const open = data && (data.status === 'ONGOING' || data.status === 'ENDED');

  const markDone = (photoId: number) => {
    if (!user) return;
    const next = new Set(done); next.add(photoId); setDone(next);
    try { localStorage.setItem(doneKey(id, user.id), JSON.stringify([...next])); } catch { /* 저장 못 해도 진행 */ }
  };

  const savePeople = async (ids: number[]) => {
    if (current == null) return;
    setBusy(true);
    try {
      const next = await gatheringApi.setPhotoPeople(id, current, ids);
      if (ids.length === 0) markDone(current);
      setData(next); setEditing(null); setCaption(null);
    } catch (e) {
      toast(apiErrorMessage(e, '저장하지 못했어요. 다시 시도해 주세요.'), { kind: 'error' });
    } finally { setBusy(false); }
  };

  const answer = async (photoId: number, consent: 'OK' | 'NO') => {
    setBusy(true);
    try {
      setData(await gatheringApi.setPhotoConsent(id, photoId, consent)); setCaption(null);
      toast(consent === 'OK' ? '올려도 된다고 알렸어요.' : '이 사진은 꾸러미에서 빠져요.');
    } catch (e) {
      toast(apiErrorMessage(e, '저장하지 못했어요. 다시 시도해 주세요.'), { kind: 'error' });
    } finally { setBusy(false); }
  };

  const text = caption ?? kit?.caption ?? '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast('글을 복사했어요. 인스타그램에 붙여 넣으세요.', { kind: 'success' }); }
    catch { toast('복사하지 못했어요. 글을 길게 눌러 복사해 주세요.', { kind: 'error' }); }
  };
  const savePhotos = async () => {
    if (!kit?.photos.length) return;
    setSaving(true);
    try {
      const files = await Promise.all(kit.photos.map(async (p, i) => {
        const r = await fetch(p.imageUrl);
        if (!r.ok) throw new Error(String(r.status));
        const b = await r.blob();
        const ext = b.type === 'image/png' ? 'png' : 'jpg';
        return new File([b], `happiness-${id}-${i + 1}.${ext}`, { type: b.type || 'image/jpeg' });
      }));
      if (navigator.canShare?.({ files })) {
        await navigator.share({ files });
      } else {
        files.forEach((f) => {
          const url = URL.createObjectURL(f);
          const a = document.createElement('a'); a.href = url; a.download = f.name; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
        });
        toast(`사진 ${files.length}장을 내려받았어요.`, { kind: 'success' });
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast('사진을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', { kind: 'error' });
    } finally { setSaving(false); }
  };

  const back = <Link to={`/gatherings/${id}?tab=story`} style={{ fontSize: 14, color: COLORS.textSecondary, textDecoration: 'none' }}>← 모임으로</Link>;

  if (error) {
    return <main style={{ maxWidth: 560, margin: '0 auto', padding: '20px 16px' }}>{back}<p role="alert" style={{ ...sub, marginTop: 24 }}>{error}</p></main>;
  }
  if (!data || !user) {
    return (
      <main style={{ maxWidth: 560, margin: '0 auto', padding: '20px 16px' }} aria-busy="true">
        {back}
        {[0, 1].map((i) => <div key={i} style={{ ...card, height: 160, marginTop: 16, background: COLORS.fill, border: 'none' }} />)}
      </main>
    );
  }

  const tagged = data.myPhotos.filter((p) => p.people.length > 0 || done.has(p.photoId));
  const step = data.myPhotos.length - todo.length + (editing == null ? 1 : 0);

  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: '20px 16px calc(112px + env(safe-area-inset-bottom, 0px))' }}>
      <style>{`.credits-chip:focus-visible{outline:2px solid ${COLORS.primary};outline-offset:2px}`}</style>
      {back}
      <h1 style={{ fontSize: 22, fontWeight: 800, color: COLORS.text, margin: '14px 0 4px' }}>출사 사진 정리</h1>
      <p style={sub}>{data.title} · 누가 나왔는지 고르면 해피가 인스타에 올릴 사진과 글을 챙겨 둬요.</p>

      {!open && <p style={{ ...card, ...sub }}>모임이 시작된 뒤에 사진을 정리할 수 있어요.</p>}

      {open && pending.length > 0 && (
        <section style={card} aria-labelledby="credits-me">
          <h2 id="credits-me" style={h2}>나를 찍은 사진 {pending.length}장이 왔어요</h2>
          <p style={sub}>올려도 되는지 알려 주세요. "올리지 말아 주세요"를 고르면 그 사진은 누구의 꾸러미에도 들어가지 않아요.</p>
          {pending.map((a) => (
            <div key={a.photoId} style={{ display: 'grid', gridTemplateColumns: '96px 1fr', gap: 12, alignItems: 'center', marginBottom: 12 }}>
              <img src={a.imageUrl} alt={`${a.takenBy.name}님이 찍은 사진`} style={thumb} loading="lazy" />
              <div>
                <p style={{ fontSize: 14, color: COLORS.text, margin: '0 0 8px' }}>{a.takenBy.name}님이 찍었어요</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button size="sm" disabled={busy} onClick={() => answer(a.photoId, 'OK')}>올려도 돼요</Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => answer(a.photoId, 'NO')}>올리지 말아 주세요</Button>
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {open && currentPhoto && (
        <section style={card} aria-labelledby="credits-who">
          <p style={{ fontSize: 13, color: COLORS.textMuted, margin: '0 0 6px' }}>
            {editing == null ? `내 사진 ${Math.min(step, data.myPhotos.length)} / ${data.myPhotos.length}` : '다시 고르기'}
          </p>
          <h2 id="credits-who" style={h2}>이 사진에 누가 나왔나요?</h2>
          <img src={currentPhoto.imageUrl} alt="내가 올린 출사 사진" style={{ ...thumb, aspectRatio: '4 / 3', margin: '12px 0 14px' }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }} role="group" aria-label="사진에 나온 사람">
            {data.participants.map((p) => (
              <Chip key={p.memberId} on={picked.includes(p.memberId)}
                label={p.memberId === user.id ? `${p.name} (나)` : p.name}
                onClick={() => setPicked((cur) => (cur.includes(p.memberId) ? cur.filter((x) => x !== p.memberId) : [...cur, p.memberId]))} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button disabled={busy || picked.length === 0} loading={busy && picked.length > 0} onClick={() => savePeople(picked)}>
              {picked.length}명 고름 · {editing == null ? '다음 사진' : '저장'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => savePeople([])}>사람이 안 나왔어요</Button>
            {editing != null && <Button variant="ghost" onClick={() => setEditing(null)}>취소</Button>}
          </div>
          <p style={{ fontSize: 13, color: COLORS.textMuted, margin: '12px 0 0' }}>표시된 사람에게 "올려도 될까요?"를 물어봐요. 허락한 사진만 꾸러미에 들어가요.</p>
        </section>
      )}

      {open && data.myPhotos.length === 0 && data.aboutMe.length === 0 && (
        <section style={{ ...card, textAlign: 'center' }}>
          <h2 style={h2}>아직 올린 사진이 없어요</h2>
          <p style={sub}>모임 이야기에 사진을 올리면 여기서 누가 나왔는지 고를 수 있어요.</p>
          <Link to={`/gatherings/${id}?tab=story`} style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>사진 올리러 가기 →</Link>
        </section>
      )}

      {open && kit && (data.myPhotos.length > 0 || data.aboutMe.length > 0) && (
        <section style={card} aria-labelledby="credits-kit">
          <h2 id="credits-kit" style={h2}>인스타 꾸러미</h2>
          <p style={sub}>
            사진 {kit.photos.length}장
            {kit.undecided > 0 && ` · 아직 안 고른 사진 ${kit.undecided}장`}
            {kit.waiting > 0 && ` · 허락 기다리는 중 ${kit.waiting}장`}
            {kit.excluded > 0 && ` · 빠진 사진 ${kit.excluded}장`}
          </p>
          {kit.photos.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 14 }}>
              {kit.photos.map((p) => (
                <img key={p.photoId} src={p.imageUrl} alt={p.takenBy ? `${p.takenBy.name}님이 찍은 사진` : '내 사진'} style={thumb} loading="lazy" />
              ))}
            </div>
          ) : (
            <p style={{ ...sub, background: COLORS.fill, borderRadius: 10, padding: 12 }}>아직 올릴 수 있는 사진이 없어요. 누가 나왔는지 고르고 허락이 오면 여기에 모여요.</p>
          )}

          <label htmlFor="credits-caption" style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>글 초안</label>
          <textarea id="credits-caption" value={text} onChange={(e) => setCaption(e.target.value)} rows={5}
            style={{ width: '100%', boxSizing: 'border-box', margin: '6px 0 14px', padding: 12, borderRadius: 10, border: `1px solid ${COLORS.border}`,
              fontSize: 16, lineHeight: 1.5, color: COLORS.text, fontFamily: 'inherit', resize: 'vertical' }} />

          {kit.tags.length > 0 && (
            <>
              <p style={{ fontSize: 14, fontWeight: 700, color: COLORS.text, margin: '0 0 6px' }}>태그할 사람</p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 16px' }}>
                {kit.tags.map((t) => (
                  <li key={t.person.memberId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderBottom: `1px solid ${COLORS.borderLight}`, fontSize: 14 }}>
                    <span style={{ color: COLORS.text }}>{t.person.name}{t.person.instagramId ? ` @${t.person.instagramId}` : ''}</span>
                    <span style={{ color: COLORS.textMuted }}>{roleLabel(t)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button disabled={kit.photos.length === 0} loading={saving} onClick={savePhotos}>사진 {kit.photos.length}장 저장</Button>
            <Button variant="secondary" onClick={copy}>글 복사</Button>
            <Button variant="secondary" onClick={() => window.open('https://www.instagram.com/', '_blank', 'noopener')}>인스타 열기</Button>
          </div>
          <p style={{ fontSize: 13, color: COLORS.textMuted, margin: '12px 0 0' }}>사진을 저장하고 글을 복사한 뒤, 인스타그램에서 직접 올려 주세요. 해피는 대신 올리지 않아요.</p>
        </section>
      )}

      {open && tagged.length > 0 && (
        <section style={card} aria-labelledby="credits-done">
          <h2 id="credits-done" style={h2}>고른 사진</h2>
          <p style={sub}>누르면 다시 고를 수 있어요.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {tagged.map((p) => (
              <button key={p.photoId} type="button" className="credits-chip" onClick={() => setEditing(p.photoId)}
                aria-label={`다시 고르기 — ${p.people.length ? p.people.map((x) => nameOf(x.memberId)).join(', ') : '사람 없음'}`}
                style={{ padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}>
                <img src={p.imageUrl} alt="" style={thumb} loading="lazy" />
                <span style={{ display: 'block', fontSize: 12, color: COLORS.textMuted, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.people.length ? `${p.people.length}명` : '사람 없음'}
                  {p.people.some((x) => x.consent === 'PENDING') ? ' · 대기' : p.people.some((x) => x.consent === 'NO') ? ' · 빠짐' : ''}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
