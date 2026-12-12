import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import { apiCall } from '../../api/typedApi';
import {
  FILL_THRESHOLD, HUNT_PRESETS, assignHunt, dominantColors, type HuntPhotoColors, type HuntSlot, type RGB,
} from '../../utils/colorHunt';
import { confirmDialog } from '../../utils/confirm';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 색 사냥 (시안 H, DESIGN_PROMPT_light-forecast-color-hunt.md) — 모임장이 그날의 색 3~5개를 내고,
 * 출사 중·후에 올라온 사진의 대표 색으로 칸을 채운다. 색 맞추기는 브라우저에서만 한다(저장 없음).
 */
type Color = { hex: string; name: string };
type Props = { gathering: any; canEdit: boolean };

const SAMPLE = 40;
const cache = new Map<string, RGB[] | null>();

function photoColors(url: string): Promise<RGB[] | null> {
  if (cache.has(url)) return Promise.resolve(cache.get(url)!);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = SAMPLE; c.height = SAMPLE;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
        const d = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
        const px: RGB[] = [];
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
        const out = dominantColors(px, 6);
        cache.set(url, out);
        resolve(out);
      } catch {
        cache.set(url, null); // 다른 출처 이미지라 캔버스로 읽을 수 없음
        resolve(null);
      }
    };
    img.onerror = () => { cache.set(url, null); resolve(null); };
    img.src = url;
  });
}

async function analyze(photos: { id: number; imageUrl: string; memberName: string }[]): Promise<HuntPhotoColors[]> {
  const out: HuntPhotoColors[] = [];
  for (let i = 0; i < photos.length; i += 4) {
    const batch = photos.slice(i, i + 4);
    const cs = await Promise.all(batch.map((p) => photoColors(p.imageUrl)));
    batch.forEach((p, j) => { if (cs[j]?.length) out.push({ ...p, colors: cs[j]! }); });
  }
  return out;
}

export default function ColorHuntCard({ gathering, canEdit }: Props) {
  const id = gathering?.id;
  const [colors, setColors] = useState<Color[] | null>(null);
  const [status, setStatus] = useState('');
  const [slots, setSlots] = useState<HuntSlot[] | null>(null);
  const [photoCount, setPhotoCount] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Color[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const res = await apiCall('GET /gatherings/{gatheringId}/color-hunt', { params: { gatheringId: id } });
      setColors(res.colors);
      setStatus(res.status);
      setPhotoCount(res.photos.length);
      if (res.colors.length && res.photos.length) {
        const analyzed = await analyze(res.photos);
        setSlots(assignHunt(res.colors.map((c) => c.hex), analyzed));
      } else {
        setSlots(null);
      }
    } catch {
      setColors([]);
    }
  };
  useEffect(() => { if (id) load(); }, [id]);

  if (colors == null) return null;
  const ended = status === 'ENDED';
  if (!colors.length && !(canEdit && !ended)) return null;

  const startEdit = () => {
    setDraft(colors.length ? colors.map((c) => ({ ...c })) : HUNT_PRESETS[0].colors.slice(0, 5).map((c) => ({ ...c })));
    setError('');
    setEditing(true);
  };
  const save = async (next: Color[]) => {
    setSaving(true); setError('');
    try {
      const res = await apiCall('PUT /gatherings/{gatheringId}/color-hunt', { params: { gatheringId: id }, body: { colors: next } });
      setColors(res.colors);
      setEditing(false);
      load();
    } catch (e: any) {
      setError(apiErrorMessage(e, '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'));
    } finally {
      setSaving(false);
    }
  };
  const setRow = (i: number, patch: Partial<Color>) => setDraft((d) => d.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const card: React.CSSProperties = { marginBottom: 20, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 16, background: COLORS.surface };
  const pill = (dark: boolean): React.CSSProperties => ({
    minHeight: 40, padding: '0 14px', borderRadius: 999, border: dark ? 'none' : `1px solid ${COLORS.border}`, cursor: 'pointer',
    background: dark ? COLORS.primary : COLORS.surface, color: dark ? '#FFFFFF' : COLORS.text, fontSize: 13, fontWeight: 700,
  });

  if (editing) {
    return (
      <section aria-labelledby="color-hunt-title" style={card}>
        <h2 id="color-hunt-title" style={{ margin: 0, fontSize: 16, fontWeight: 800, color: COLORS.text }}>오늘의 색 고르기</h2>
        <p style={{ margin: '4px 0 12px', fontSize: 13, color: COLORS.textSecondary }}>3~5가지. 참여자가 이 색이 담긴 사진을 올리면 칸이 채워져요.</p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {HUNT_PRESETS.map((p) => (
            <button key={p.label} type="button" onClick={() => setDraft(p.colors.map((c) => ({ ...c })))} style={{ ...pill(false), minHeight: 34, fontSize: 12, background: COLORS.fill, border: 'none' }}>
              {p.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {draft.map((c, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="color" value={c.hex} aria-label={`${i + 1}번째 색`} onChange={(e) => setRow(i, { hex: e.target.value.toUpperCase() })}
                style={{ width: 44, height: 44, padding: 0, border: `1px solid ${COLORS.border}`, borderRadius: 10, background: 'none', cursor: 'pointer' }} />
              <input value={c.name} maxLength={12} aria-label={`${i + 1}번째 색 이름`} placeholder="색 이름" onChange={(e) => setRow(i, { name: e.target.value })}
                style={{ flex: 1, minWidth: 0, height: 44, padding: '0 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, fontSize: 14, color: COLORS.text, background: COLORS.surface }} />
              <button type="button" aria-label={`${c.name || i + 1 + '번째'} 색 빼기`} disabled={draft.length <= 3} onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}
                style={{ width: 40, height: 40, borderRadius: 10, border: 'none', background: COLORS.fill, cursor: draft.length <= 3 ? 'not-allowed' : 'pointer', opacity: draft.length <= 3 ? 0.4 : 1, color: COLORS.text, fontSize: 16 }}>×</button>
            </div>
          ))}
        </div>
        {draft.length < 5 && (
          <button type="button" onClick={() => setDraft((d) => [...d, { hex: '#888888', name: '' }])} style={{ ...pill(false), marginTop: 8 }}>＋ 색 추가</button>
        )}
        {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13, color: COLORS.dangerText }}>{error}</p>}
        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => save(draft)} disabled={saving} style={{ ...pill(true), flex: 1, minHeight: 46 }}>{saving ? '저장 중' : '이 색으로 정하기'}</button>
          <button type="button" onClick={() => setEditing(false)} style={{ ...pill(false), minHeight: 46 }}>취소</button>
          {colors.length > 0 && (
            <button type="button" onClick={async () => { if (await confirmDialog({ title: '색 사냥을 끌까요?', message: '고른 색이 지워져요.', confirmLabel: '끄기', danger: true })) save([]); }} style={{ ...pill(false), minHeight: 46, color: COLORS.dangerText }}>끄기</button>
          )}
        </div>
      </section>
    );
  }

  if (!colors.length) {
    return (
      <section aria-labelledby="color-hunt-title" style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex' }} aria-hidden="true">
          {HUNT_PRESETS[0].colors.map((c, i) => <span key={c.hex} style={{ width: 18, height: 28, background: c.hex, borderRadius: i === 0 ? '6px 0 0 6px' : i === 4 ? '0 6px 6px 0' : 0 }} />)}
        </div>
        <div style={{ flex: 1, minWidth: 180 }}>
          <h2 id="color-hunt-title" style={{ margin: 0, fontSize: 15, fontWeight: 800, color: COLORS.text }}>색 사냥 열기</h2>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: COLORS.textSecondary }}>그날 찾아 올 색 다섯 개를 정하면 출사가 작은 게임이 돼요.</p>
        </div>
        <button type="button" onClick={startEdit} style={pill(true)}>색 고르기</button>
      </section>
    );
  }

  const live = status === 'ONGOING' || ended;
  const filled = slots ? slots.filter((s) => s.filled).length : 0;
  const done = filled === colors.length;
  return (
    <section aria-labelledby="color-hunt-title" style={card}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <h2 id="color-hunt-title" style={{ margin: 0, fontSize: 16, fontWeight: 800, color: COLORS.text, flex: 1 }}>색 사냥</h2>
        {canEdit && !ended && <button type="button" onClick={startEdit} style={{ border: 'none', background: 'none', padding: 4, fontSize: 13, fontWeight: 700, color: COLORS.textSecondary, cursor: 'pointer' }}>색 바꾸기</button>}
      </div>
      <p style={{ margin: '4px 0 12px', fontSize: 13, color: COLORS.textSecondary }}>
        {live ? `올라온 사진 ${photoCount}장에서 색을 찾았어요. 일치 ${FILL_THRESHOLD}% 이상이면 칸이 채워져요.` : '출사 날 이 색들을 사진으로 잡아 와 주세요. 사진을 올리면 칸이 채워져요.'}
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {colors.map((c, i) => {
          const s = slots?.[i];
          const got = !!s?.filled && s.photo;
          return (
            <li key={c.hex} style={{ display: 'flex', gap: 10, alignItems: 'stretch', height: 64 }}>
              <span aria-hidden="true" style={{ width: 48, borderRadius: 10, background: c.hex, border: `1px solid ${COLORS.border}`, flex: '0 0 auto' }} />
              <div style={{
                position: 'relative', flex: 1, minWidth: 0, borderRadius: 10, overflow: 'hidden', display: 'flex', alignItems: 'center', padding: '0 12px',
                border: got ? 'none' : `1.5px dashed ${COLORS.textHint}`,
              }}>
                {got && <img src={s!.photo!.imageUrl} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
                {got && <span aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.38)' }} />}
                <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 2, color: got ? '#FFFFFF' : COLORS.text, minWidth: 0 }}>
                  <span style={{ fontSize: 14, fontWeight: 800 }}>{c.name}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: got ? '#FFFFFF' : COLORS.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {got ? `${s!.photo!.memberName} · 일치 ${s!.percent}%` : live && s?.photo ? `가장 가까운 사진 ${s.percent}%` : live ? '아직 못 찾았어요' : '출사 날 찾아 주세요'}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {live && (
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={colors.length} aria-valuenow={filled} aria-label="찾은 색" style={{ flex: 1, height: 8, borderRadius: 999, background: COLORS.fill, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${(filled / colors.length) * 100}%`, background: COLORS.primary, transition: 'width .4s' }} />
          </div>
          <span style={{ fontSize: 12, fontWeight: 700, color: COLORS.text }}>{slots ? `${filled} / ${colors.length}` : '색 읽는 중'}</span>
        </div>
      )}
      {done && slots && (
        <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${COLORS.primary}`, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 180, fontSize: 13, lineHeight: 1.5, color: COLORS.text }}><strong>팔레트 완성!</strong> 다섯 장을 모아 작업으로 남겨 보세요.</span>
          <Link to={`/series?new=1&title=${encodeURIComponent(`${gathering.title} 팔레트`)}`} style={{ ...pill(true), display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>작업으로 만들기</Link>
        </div>
      )}
    </section>
  );
}
