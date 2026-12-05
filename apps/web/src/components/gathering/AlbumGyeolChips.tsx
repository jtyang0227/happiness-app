import React, { useEffect, useState } from 'react';
import { COLORS, MOOD_COLORS } from '../../constants/colors';
import { MoodSwatch } from '../photo/MoodTag';
import { moodCounts, moodOfPixels } from '../../utils/gyeolRead';

/**
 * 출사 앨범의 결 (결 P1 D2, photo-mood/PLANNING_photo-mood-gyeol.md 6절) — 앨범 사진의 결을 브라우저에서 읽어
 * "전체 / 평온함 18 / 시원함 13 …" 칩으로 나눠 보게 한다. 모임 사진엔 결이 저장돼 있지 않아 읽기만 하고 저장하지 않는다.
 * 사진을 캔버스로 읽지 못하면(다른 출처 등) 그 사진은 "전체"에서만 보인다. 읽힌 사진이 3장 미만이면 칩을 숨긴다.
 */
const SAMPLE = 48;
const cache = new Map<string, string | null>();

function readMood(url: string): Promise<string | null> {
  if (cache.has(url)) return Promise.resolve(cache.get(url)!);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const done = (m: string | null) => { cache.set(url, m); resolve(m); };
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = SAMPLE; c.height = SAMPLE;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
        done(moodOfPixels(ctx.getImageData(0, 0, SAMPLE, SAMPLE).data, SAMPLE, SAMPLE));
      } catch {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.src = url;
  });
}

/** 사진 주소 → 결. 4장씩 읽는다 */
export function useAlbumMoods(urls: string[]): { moods: Record<string, string | null>; reading: boolean } {
  const [moods, setMoods] = useState<Record<string, string | null>>({});
  const [reading, setReading] = useState(false);
  const key = urls.join('\n');
  useEffect(() => {
    let alive = true;
    if (urls.length === 0) return undefined;
    setReading(true);
    (async () => {
      for (let i = 0; i < urls.length && alive; i += 4) {
        const batch = urls.slice(i, i + 4);
        const ms = await Promise.all(batch.map(readMood));
        if (!alive) return;
        setMoods((prev) => {
          const next = { ...prev };
          batch.forEach((u, j) => { next[u] = ms[j]; });
          return next;
        });
      }
      if (alive) setReading(false);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { moods, reading };
}

type Props = {
  total: number;
  moods: (string | null | undefined)[];
  reading: boolean;
  value: string | null;
  onChange: (mood: string | null) => void;
};

export default function AlbumGyeolChips({ total, moods, reading, value, onChange }: Props) {
  const counts = moodCounts(moods).filter((c) => (MOOD_COLORS as any)[c.mood]);
  const read = counts.reduce((a, c) => a + c.count, 0);
  if (read < 3) {
    return reading ? <div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 10 }}>사진의 결을 읽는 중…</div> : null;
  }
  const chip = (key: string, label: React.ReactNode, on: boolean, onClick: () => void, aria: string) => (
    <button key={key} type="button" aria-pressed={on} aria-label={aria} onClick={onClick} style={{
      flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 14px',
      borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
      background: on ? COLORS.primary : COLORS.fill, color: on ? '#FFFFFF' : COLORS.text,
    }}>{label}</button>
  );
  return (
    <div style={{ marginBottom: 12 }}>
      <div role="group" aria-label="결로 나눠 보기" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
        {chip('all', `전체 ${total}`, value == null, () => onChange(null), `전체 ${total}장`)}
        {counts.map((c) => {
          const m = (MOOD_COLORS as any)[c.mood];
          const on = value === c.mood;
          return chip(c.mood, <><MoodSwatch color={m.dot} size={8} tone={on ? 'dark' : 'light'} />{m.label} {c.count}</>, on,
            () => onChange(on ? null : c.mood), `${m.label} ${c.count}장`);
        })}
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textMuted }}>
        {value ? `${(MOOD_COLORS as any)[value]?.label} 사진 ${counts.find((c) => c.mood === value)?.count ?? 0}장` : '사진의 색으로 짐작한 결이에요'}
        {reading ? ' · 읽는 중…' : ''}
      </p>
    </div>
  );
}
