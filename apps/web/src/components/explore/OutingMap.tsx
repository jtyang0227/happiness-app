import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import { regionOf } from '../../utils/outingRegion';

/**
 * 둘러보기 첫 화면 "내 출사 지도" (PLANNING_outing-map.md, DESIGN_PROMPT_outing-map.md — 시안 A).
 * 로그인 회원만. 출사 = 참여한 모임 중 진행 중·끝난 것(GET /gatherings/my/history).
 * 동그라미(시·도, 크기 = 횟수)를 누르면 카드가 그 출사로 바뀌고, "따라가기"는 다녀온 순서대로 선을 잇는다.
 */
const COLLAPSE_KEY = 'explore_outing_map_collapsed';
const STEP_MS = 700;

type Outing = {
  id: number; title: string; location: string; status: string; startDateTime: string;
  thumbnailUrl?: string | null; myPhotoCount?: number; participantCount?: number;
  region: { key: string; x: number; y: number } | null;
};

function readCollapsed() {
  // 기본은 접힘 — 둘러보기 첫 화면에서 사진 목록이 밀려 내려가지 않게. 펼친 적이 있으면 그대로 연다.
  try { return window.localStorage.getItem(COLLAPSE_KEY) !== '0'; } catch { return true; }
}
function writeCollapsed(v: boolean) {
  try { window.localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0'); } catch { /* 저장 못 해도 동작 */ }
}
function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** 0 → 값으로 0.8초 동안 올라가는 숫자 */
function useCountUp(value: number) {
  const [shown, setShown] = useState(reducedMotion() ? value : 0);
  useEffect(() => {
    if (reducedMotion()) { setShown(value); return undefined; }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 800);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

function Stat({ value, label }: { value: number; label: string }) {
  const n = useCountUp(value);
  return (
    <div style={{ background: COLORS.fill, borderRadius: 12, padding: '10px 12px', minWidth: 0 }}>
      <div style={{ fontSize: 20, fontWeight: 800, color: COLORS.text, fontVariantNumeric: 'tabular-nums' }}>{n}</div>
      <div style={{ fontSize: 12, color: COLORS.textSecondary }}>{label}</div>
    </div>
  );
}

function KoreaOutline() {
  return (
    <>
      <path d="M118 34 L160 22 L214 40 L238 74 L250 126 L262 182 L270 236 L254 282 L222 300 L176 296 L134 286 L112 258 L96 216 L104 176 L88 140 L100 98 Z"
        fill="#F0F0F0" stroke="#E2E2E2" strokeWidth="1" />
      <ellipse cx="96" cy="350" rx="30" ry="12" fill="#F0F0F0" stroke="#E2E2E2" strokeWidth="1" />
    </>
  );
}

export default function OutingMap() {
  const [items, setItems] = useState<Outing[] | null>(null);
  const [companions, setCompanions] = useState<Record<string, number>>({});
  const [failed, setFailed] = useState(false);
  const [year, setYear] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  const [step, setStep] = useState<number | null>(null); // null = 전부 보임
  const [collapsed, setCollapsed] = useState(true);
  const [showRoute, setShowRoute] = useState(false); // 따라가기를 한 번 하면 선을 남긴다
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { setCollapsed(readCollapsed()); }, []);
  useEffect(() => {
    let alive = true;
    gatheringApi.getMyHistory()
      .then((h: any) => {
        if (!alive) return;
        // 오래된 순(따라가기 순서)
        const list: Outing[] = (h?.items || [])
          .filter((g: any) => g.startDateTime)
          .map((g: any) => ({ ...g, region: regionOf(g.location) }))
          .sort((a: Outing, b: Outing) => a.startDateTime.localeCompare(b.startDateTime));
        setItems(list);
        setCompanions(h?.companionCountByYear || {});
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const years = useMemo(() => {
    const s = new Set((items || []).map((o) => o.startDateTime.slice(0, 4)));
    return Array.from(s).sort();
  }, [items]);
  const curYear = year ?? years[years.length - 1] ?? String(new Date().getFullYear());
  const list = useMemo(() => (items || []).filter((o) => o.startDateTime.startsWith(curYear)), [items, curYear]);

  // 연도가 바뀌면 가장 최근 출사를 고른다
  useEffect(() => { setSel(Math.max(0, list.length - 1)); }, [list]);

  if (failed || items === null) {
    return failed ? null : (
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 16px 0' }}>
        <div aria-hidden="true" style={{ height: 52, borderRadius: 14, background: COLORS.fill }} />
      </div>
    );
  }

  const stopPlay = () => { if (timer.current) clearInterval(timer.current); timer.current = null; setStep(null); };
  const playing = step !== null;
  const visible = playing ? list.slice(0, step!) : list;

  const counts: Record<string, number> = {};
  visible.forEach((o) => { if (o.region) counts[o.region.key] = (counts[o.region.key] || 0) + 1; });
  const places = new Set(list.map((o) => o.region?.key || `?${o.location}`)).size;
  const photos = list.reduce((s, o) => s + (o.myPhotoCount || 0), 0);
  const cur = list[Math.min(sel, list.length - 1)];

  const pins = Object.keys(counts).map((key) => {
    const r = visible.find((o) => o.region?.key === key)!.region!;
    return { key, x: r.x, y: r.y, n: counts[key], d: Math.min(66, 26 + counts[key] * 10) };
  });
  const segments: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const located = visible.filter((o) => o.region);
  for (let i = 1; (playing || showRoute) && i < located.length; i += 1) {
    const a = located[i - 1].region!; const b = located[i].region!;
    if (a.key !== b.key) segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }

  const pickRegion = (key: string) => {
    if (playing) stopPlay();
    const idx = list.map((o, i) => ({ o, i })).filter((x) => x.o.region?.key === key).map((x) => x.i);
    // 같은 지역을 다시 누르면 그 지역의 이전 출사로
    const pos = idx.indexOf(sel);
    setSel(pos > 0 ? idx[pos - 1] : idx[idx.length - 1]);
  };

  const play = () => {
    if (playing) { stopPlay(); return; }
    if (list.length < 2) return;
    if (reducedMotion()) { setShowRoute(true); return; }
    setStep(1); setSel(0); setShowRoute(true);
    let s = 1;
    timer.current = setInterval(() => {
      if (s >= list.length) { stopPlay(); setSel(list.length - 1); return; }
      s += 1; setStep(s); setSel(s - 1);
    }, STEP_MS);
  };

  const toggleCollapsed = () => { const v = !collapsed; setCollapsed(v); writeCollapsed(v); };
  const thisYear = curYear === String(new Date().getFullYear());
  const heading = thisYear ? '올해' : `${curYear}년엔`;

  if (collapsed) {
    if (!list.length) return null; // 다녀온 출사가 없으면 위 출사 종이가 모임으로 안내한다
    return (
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '12px 16px 0' }}>
        <button type="button" onClick={toggleCollapsed} className="om-btn" aria-expanded={false}
          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, padding: '0 16px', border: 'none', borderRadius: 14, background: COLORS.fill, cursor: 'pointer', textAlign: 'left' }}>
          <span style={{ minWidth: 0, fontSize: 14, color: COLORS.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <strong style={{ fontWeight: 700 }}>{heading} 출사 {list.length}번</strong>
            <span style={{ color: COLORS.textSecondary }}> · {places}곳 · 사진 {photos}장</span>
          </span>
          <span style={{ flexShrink: 0, fontSize: 13, fontWeight: 600, color: COLORS.text }}>지도 보기 ›</span>
        </button>
      </div>
    );
  }

  const empty = list.length === 0;
  const card = cur && (
    <Link to={cur.status === 'ENDED' ? `/gatherings/${cur.id}/album` : `/gatherings/${cur.id}`} className="om-card"
      style={{ padding: 14, borderRadius: 16, border: `1px solid ${COLORS.border}`, display: 'flex', gap: 12, alignItems: 'center', textDecoration: 'none', color: COLORS.text, background: COLORS.surface }}>
      {cur.thumbnailUrl ? (
        <img src={cur.thumbnailUrl} alt="" loading="lazy" style={{ width: 56, height: 56, borderRadius: 12, objectFit: 'cover', flexShrink: 0, background: COLORS.fill }} />
      ) : (
        <span aria-hidden="true" style={{ width: 56, height: 56, borderRadius: 12, flexShrink: 0, background: COLORS.fill, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={COLORS.textMuted} strokeWidth="1.6"><path d="M4 8h3l2-2h6l2 2h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
        </span>
      )}
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: 'block', fontSize: 12, color: COLORS.textSecondary }}>
          {cur.startDateTime.slice(0, 10).replace(/-/g, '.')} · {cur.location}
          {cur.status === 'ONGOING' ? ' · 진행 중' : ''}
        </span>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 700, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cur.title}</span>
        <span style={{ display: 'block', fontSize: 13, color: COLORS.textSecondary, marginTop: 4 }}>
          사진 {cur.myPhotoCount || 0}장 · {Math.max(0, (cur.participantCount || 1) - 1)}명과 함께
        </span>
      </span>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3 L11 8 L6 13" fill="none" stroke={COLORS.text} strokeWidth="1.6" /></svg>
    </Link>
  );

  return (
    <section aria-label="내 출사 지도" style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 16px 0' }}>
      <style>{`
        .om-grid { display: flex; flex-direction: column; gap: 14px; }
        .om-pin { transition: transform .25s ease; }
        .om-pin:focus-visible, .om-btn:focus-visible, .om-card:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        .om-card:hover { border-color: ${COLORS.text} !important; }
        .om-desk { display: none; }
        .om-mobile { display: flex; }
        @media (min-width: 768px) {
          .om-desk { display: block; }
          .om-mobile { display: none !important; }
          .om-grid { display: grid; grid-template-columns: 360px minmax(0, 1fr); align-items: start; gap: 24px; }
        }
        @media (prefers-reduced-motion: reduce) { .om-pin { transition: none; } }
      `}</style>
      <div className="om-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            {years.length > 1 ? (
              <div role="group" aria-label="연도" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {years.map((y) => (
                  <button key={y} type="button" className="om-btn" aria-pressed={y === curYear}
                    onClick={() => { stopPlay(); setShowRoute(false); setYear(y); }}
                    style={{ minHeight: 36, padding: '0 14px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 700,
                      background: y === curYear ? COLORS.primary : COLORS.fill, color: y === curYear ? '#FFFFFF' : COLORS.textSecondary }}>
                    {y}
                  </button>
                ))}
              </div>
            ) : (
              <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary }}>{curYear} 나의 출사</span>
            )}
            <button type="button" onClick={toggleCollapsed} className="om-btn"
              style={{ minHeight: 36, padding: '0 4px', border: 'none', background: 'transparent', color: COLORS.textSecondary, fontSize: 13, cursor: 'pointer' }}>
              접기
            </button>
          </div>
          <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.6px', lineHeight: 1.3, color: COLORS.text }}>
            {empty ? '아직 다녀온 출사가 없어요' : <>{heading} <span style={{ textDecoration: 'underline', textUnderlineOffset: 5 }}>{list.length}번</span> 떠났어요</>}
          </h2>
          {!empty && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              <Stat value={places} label="다녀온 곳" />
              <Stat value={photos} label="남긴 사진" />
              <Stat value={companions[curYear] || 0} label="함께 간 사람" />
            </div>
          )}
          {!empty && <div className="om-desk">{card}</div>}
          {!empty && <p className="om-desk" style={{ margin: 0, fontSize: 12, color: COLORS.textSecondary }}>지도 위 동그라미를 눌러 보세요.</p>}
        </div>

        <div style={{ position: 'relative', borderRadius: 20, background: '#FAFAFA', border: '1px solid #EEEEEE', overflow: 'hidden', aspectRatio: '358 / 400', maxHeight: 440, width: '100%', maxWidth: 420, justifySelf: 'center' }}>
          <svg viewBox="0 0 358 400" preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true">
            <KoreaOutline />
            {segments.map((s, i) => (
              <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={COLORS.text} strokeWidth="1.5" strokeDasharray="4 4" />
            ))}
          </svg>
          {pins.map((p) => {
            const active = cur?.region?.key === p.key;
            const hit = Math.max(44, p.d);
            return (
              <React.Fragment key={p.key}>
                <button type="button" className="om-pin" aria-label={`${p.key} ${p.n}번`} aria-pressed={active}
                  onClick={() => pickRegion(p.key)}
                  style={{ position: 'absolute', left: `${(p.x / 358) * 100}%`, top: `${(p.y / 400) * 100}%`, width: hit, height: hit,
                    transform: 'translate(-50%, -50%)', padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', zIndex: active ? 2 : 1,
                    display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ width: p.d, height: p.d, borderRadius: '50%', boxSizing: 'border-box',
                    border: active ? `3px solid ${COLORS.text}` : `1.5px solid ${COLORS.text}`,
                    background: active ? COLORS.text : COLORS.surface, color: active ? '#FFFFFF' : COLORS.text,
                    fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all .25s ease' }}>
                    {p.n}
                  </span>
                </button>
                <span aria-hidden="true" style={{ position: 'absolute', left: `${(p.x / 358) * 100}%`, top: `calc(${(p.y / 400) * 100}% + ${p.d / 2 + 4}px)`,
                  transform: 'translateX(-50%)', fontSize: 12, fontWeight: 600, color: COLORS.text, whiteSpace: 'nowrap', pointerEvents: 'none' }}>
                  {p.key}
                </span>
              </React.Fragment>
            );
          })}
          {empty ? (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16, textAlign: 'center' }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: COLORS.text }}>첫 출사를 찾아볼까요?</span>
              <Link to="/gatherings" className="om-btn" style={{ minHeight: 44, padding: '0 18px', borderRadius: 999, background: COLORS.primary, color: '#FFFFFF', fontSize: 14, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
                출사 모임 보기
              </Link>
            </div>
          ) : (
            <>
              <span style={{ position: 'absolute', left: 12, top: 12, fontSize: 12, color: COLORS.textSecondary }}>원 크기 = 다녀온 횟수</span>
              {list.length > 1 && (
                <button type="button" onClick={play} className="om-btn"
                  style={{ position: 'absolute', right: 12, bottom: 12, minHeight: 44, padding: '0 16px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#FFFFFF', fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, zIndex: 3 }}>
                  {playing ? (
                    <><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="2" width="8" height="8" fill="#FFFFFF" /></svg>{step} / {list.length}</>
                  ) : (
                    <><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1 L11 6 L2 11 Z" fill="#FFFFFF" /></svg>따라가기</>
                  )}
                </button>
              )}
            </>
          )}
        </div>
        {!empty && (
          <div className="om-mobile" style={{ flexDirection: 'column', gap: 10 }}>
            {card}
            <p style={{ margin: 0, fontSize: 12, color: COLORS.textSecondary }}>지도 위 동그라미를 눌러 보세요.</p>
          </div>
        )}
      </div>
    </section>
  );
}
