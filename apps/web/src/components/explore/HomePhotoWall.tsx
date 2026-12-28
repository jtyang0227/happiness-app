import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS, MOOD_COLORS } from '../../constants/colors';
import { photoApi } from '../../services/api';
import PhotoModal from '../photo/PhotoModal';
import { aspectOf } from '../../utils/homeNow';
import { gridPhotoSrc } from '../../utils/photoSrc';

/**
 * 메인 "새로 올라온 사진" 벽 (DESIGN_PROMPT_home-now-wall.md, 시안 A). 로그인 회원만.
 * 칩: 팔로우(기본) · 전체 · 결 4개. 팔로우한 작가의 사진이 없으면 전체로 바꾸고 한 줄로 알린다.
 * column-count 마소니(2/3/4열), 사진을 누르면 둘러보기와 같은 사진 창(PhotoModal)이 열린다.
 */
const PAGE = 20;
const FILTER_KEY = 'home_wall_filter';
const MOODS = ['WARM', 'SERENE', 'NATURAL', 'DRAMATIC'] as const;
type Filter = 'follow' | 'all' | typeof MOODS[number];

function readFilter(): Filter {
  try {
    const v = localStorage.getItem(FILTER_KEY) as Filter | null;
    return v && (v === 'follow' || v === 'all' || (MOODS as readonly string[]).includes(v)) ? v : 'follow';
  } catch { return 'follow'; }
}

export default function HomePhotoWall({ user }: { user: any }) {
  const [filter, setFilter] = useState<Filter>(readFilter);
  const [photos, setPhotos] = useState<any[]>([]);
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [fellBack, setFellBack] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [reload, setReload] = useState(0);

  const fetchPage = useCallback(async (f: Filter, p: number) => {
    if (f === 'follow') {
      const res = await photoApi.getFeed(user.id, { page: p, size: PAGE });
      const items = Array.isArray(res?.data) ? res.data : [];
      return { items, hasNext: items.length === PAGE };
    }
    const res: any = await photoApi.search({ page: p, size: PAGE, ...(f === 'all' ? {} : { colorMood: f }) });
    return { items: Array.isArray(res?.data) ? res.data : [], hasNext: Boolean(res?.hasNext) };
  }, [user.id]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchPage(filter, 0)
      .then(async (r) => {
        if (!alive) return;
        if (filter === 'follow' && r.items.length === 0) {
          // 팔로우한 작가가 없거나 새 사진이 없으면 전체를 보여 준다
          const all = await fetchPage('all', 0);
          if (!alive) return;
          setFellBack(true);
          setPhotos(all.items); setHasNext(all.hasNext); setPage(0);
          return;
        }
        setFellBack(false);
        setPhotos(r.items); setHasNext(r.hasNext); setPage(0);
      })
      .catch(() => { if (alive) { setError('사진을 불러오지 못했어요.'); setPhotos([]); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [filter, fetchPage, reload]);

  const choose = (f: Filter) => {
    setFilter(f);
    try { localStorage.setItem(FILTER_KEY, f); } catch { /* 저장 못 해도 동작 */ }
  };

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const f = fellBack ? 'all' : filter;
      const r = await fetchPage(f, page + 1);
      setPhotos(prev => {
        const seen = new Set(prev.map(p => p.id));
        return [...prev, ...r.items.filter((p: any) => !seen.has(p.id))];
      });
      setPage(page + 1);
      setHasNext(r.hasNext);
    } catch {
      setError('사진을 더 불러오지 못했어요. 다시 눌러 주세요.');
    } finally {
      setLoadingMore(false);
    }
  };

  const chips: { key: Filter; label: string; dot?: string }[] = [
    { key: 'follow', label: '팔로우' },
    { key: 'all', label: '전체' },
    ...MOODS.map(m => ({ key: m, label: MOOD_COLORS[m].label, dot: MOOD_COLORS[m].dot })),
  ];

  return (
    <section aria-labelledby="home-wall-title" style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px 40px' }}>
      <style>{`
        .hw-chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 0 -16px; padding: 0 16px; }
        .hw-chips::-webkit-scrollbar { display: none; }
        .hw-chip:focus-visible, .hw-item:focus-visible, .hw-more:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .hw-grid { column-count: 2; column-gap: 6px; }
        @media (min-width: 768px) { .hw-grid { column-count: 3; column-gap: 10px; } }
        @media (min-width: 1024px) { .hw-grid { column-count: 4; } }
        .hw-item { break-inside: avoid; display: block; width: 100%; margin: 0 0 6px; padding: 0; border: none; border-radius: 12px; overflow: hidden; background: ${COLORS.fill}; cursor: pointer; }
        @media (min-width: 768px) { .hw-item { margin-bottom: 10px; } }
        .hw-item img { display: block; width: 100%; height: 100%; object-fit: cover; filter: blur(4px); transition: filter .4s ease, transform .3s ease; }
        .hw-item img.on { filter: none; }
        .hw-item:hover img { transform: scale(1.03); }
        @media (prefers-reduced-motion: reduce) { .hw-item img { transition: none; } .hw-item:hover img { transform: none; } }
      `}</style>
      <div style={{ height: 1, background: COLORS.border, marginBottom: 24 }} />
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <h2 id="home-wall-title" style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: '-0.3px', color: COLORS.text }}>새로 올라온 사진</h2>
        <Link to="/explore?tab=photos" style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, textDecoration: 'none', padding: '8px 0' }}>전체 보기 →</Link>
      </div>
      <div className="hw-chips" role="group" aria-label="사진 고르기" style={{ marginTop: 10 }}>
        {chips.map(c => {
          const active = filter === c.key;
          return (
            <button key={c.key} type="button" aria-pressed={active} onClick={() => choose(c.key)} className="hw-chip" style={{
              flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 14px',
              borderRadius: 999, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13,
              fontWeight: active ? 700 : 500, background: active ? COLORS.primary : COLORS.fill,
              color: active ? '#FFFFFF' : COLORS.textSecondary,
            }}>
              {c.dot && <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 2, background: c.dot }} />}
              {c.label}
            </button>
          );
        })}
      </div>
      {fellBack && !loading && photos.length > 0 && (
        <p style={{ margin: '12px 0 0', fontSize: 13, color: COLORS.textMuted }}>팔로우한 작가의 새 사진이 없어서 전체 사진을 보여 드려요.</p>
      )}

      <div style={{ marginTop: 14 }}>
        {loading ? (
          <div className="hw-grid" aria-busy="true">
            {[220, 160, 190, 240, 150, 200].map((h, i) => <div key={i} className="hw-item" style={{ height: h, cursor: 'default' }} />)}
          </div>
        ) : photos.length === 0 ? (
          <div style={{ padding: '32px 16px', borderRadius: 16, background: COLORS.fill, textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 14, color: COLORS.textSecondary }}>{error || (filter === 'follow' || filter === 'all' ? '아직 올라온 사진이 없어요.' : '아직 이 결의 사진이 없어요.')}</p>
            {error
              ? <button type="button" onClick={() => setReload(n => n + 1)} className="hw-more" style={{ marginTop: 12, minHeight: 40, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#FFFFFF', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13 }}>다시 불러오기</button>
              : filter === 'follow' || filter === 'all' ? null : <button type="button" onClick={() => choose('all')} className="hw-more" style={{ marginTop: 12, minHeight: 40, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#FFFFFF', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13 }}>전체 사진 보기</button>}
          </div>
        ) : (
          <div className="hw-grid">
            {photos.map(p => {
              const ar = aspectOf(p.imageRatio);
              return (
                <button key={p.id} type="button" className="hw-item" onClick={() => setSelected(p)}
                  aria-label={p.title ? `${p.title}${p.memberName ? `, ${p.memberName}` : ''}` : '사진 보기'}
                  style={ar ? { aspectRatio: ar } : undefined}>
                  <img loading="lazy" decoding="async" src={gridPhotoSrc(p)} alt=""
                    onLoad={e => e.currentTarget.classList.add('on')}
                    onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!loading && photos.length > 0 && hasNext && (
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          {error && <p role="alert" style={{ margin: '0 0 8px', fontSize: 13, color: COLORS.dangerText }}>{error}</p>}
          <button type="button" onClick={loadMore} disabled={loadingMore} className="hw-more" style={{
            minHeight: 44, padding: '0 22px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#FFFFFF',
            cursor: loadingMore ? 'default' : 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, color: COLORS.text,
          }}>{loadingMore ? '불러오는 중…' : '사진 더 보기'}</button>
        </div>
      )}

      {selected && (
        <PhotoModal photo={selected} onClose={() => setSelected(null)}
          onUpdated={(u: any) => setPhotos(prev => prev.map(p => (p.id === u?.id ? { ...p, ...u } : p)))} />
      )}
    </section>
  );
}
