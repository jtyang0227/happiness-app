import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import {
  STAMPS, MAX_STAMPS, dDayLabel, daysUntil, localTodayKey, nextOuting, readPaper, writePaper,
} from '../../utils/outingRoll';

/**
 * 둘러보기 맨 위 "출사 종이" (시안 D, DESIGN_PROMPT_outing-paper-roll.md). 로그인 회원만.
 * 다음 출사로 가는 길을 손그림처럼 보여 주고, 찍고 싶은 장면을 도장으로 찍는다(이 기기에 저장).
 */

// 도장이 앉을 자리(종이 너비·높이 비율, 기울기)
const SLOTS: [number, number, number][] = [
  [0.14, 0.30, -8], [0.52, 0.62, 6], [0.30, 0.08, 4], [0.66, 0.30, -5],
  [0.06, 0.62, 7], [0.36, 0.40, -3], [0.74, 0.06, 3], [0.20, 0.80, -6],
];

function routePath(seed: number) {
  const s = (seed % 5) * 6;
  return `M 30 ${232 - s} C 80 ${205 - s}, 70 ${150 + s}, 140 ${140 + s} S 240 ${112 - s}, 250 ${70 + s} S 300 ${42 - s / 2}, 322 34`;
}

function StampIcon({ d, size }: { d: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">
      <path d={d} fill="none" stroke={COLORS.text} strokeWidth={size < 30 ? 3 : 2.2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function hhmm(v: string) { return typeof v === 'string' ? v.slice(11, 16) : ''; }

export default function OutingPaper() {
  const [loading, setLoading] = useState(true);
  const [next, setNext] = useState<any>(null);
  const [recruiting, setRecruiting] = useState(0);
  const [stamps, setStamps] = useState<string[]>([]);
  const today = localTodayKey();

  useEffect(() => {
    let alive = true;
    gatheringApi.getMy()
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res) ? res : res?.data ?? [];
        const n = nextOuting(list, today);
        setNext(n);
        if (n) setStamps(readPaper(n.id));
        else gatheringApi.list({ status: 'RECRUITING', page: 0, size: 1 })
          .then((r) => { if (alive) setRecruiting(Number(r?.totalElements ?? r?.data?.totalElements ?? 0) || 0); })
          .catch(() => {});
      })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [today]);

  const update = (keys: string[]) => { setStamps(keys); if (next) writePaper(next.id, keys); };

  if (loading) {
    return (
      <section aria-busy="true" style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 16px 0' }}>
        <div style={{ height: 240, borderRadius: 8, background: COLORS.fill }} />
      </section>
    );
  }

  const days = next ? daysUntil(next.startDateTime, today) : 0;
  const ongoing = next?.status === 'ONGOING';

  return (
    <section aria-labelledby="outing-paper-title" style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 16px 0' }}>
      <style>{`
        .op-paper { height: 180px; }
        @media (min-width: 768px) { .op-paper { height: 220px; } }
        .op-layout { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-areas: "head" "paper" "tools"; gap: 14px; }
        @media (min-width: 768px) { .op-layout { grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); grid-template-areas: "head paper" "tools paper"; column-gap: 32px; row-gap: 16px; align-items: end; } }
        @keyframes opStamp { 0% { transform: scale(1.6); opacity: 0; } 60% { transform: scale(.92); opacity: 1; } 100% { transform: scale(1); } }
        .op-stamp { animation: opStamp .28s cubic-bezier(.3,1.4,.5,1) both; }
        .op-tool { transition: background .15s ease, transform .12s ease; }
        .op-tool:hover:not(:disabled) { background: ${COLORS.fill}; }
        .op-tool:active:not(:disabled) { transform: scale(.96); }
        .op-tool:focus-visible, .op-link:focus-visible { outline: 3px solid ${COLORS.primary}; outline-offset: 2px; }
        .op-link:hover { background: ${COLORS.primaryDark}; }
        @media (prefers-reduced-motion: reduce) { .op-stamp { animation: none; } .op-tool { transition: none; } }
      `}</style>

      <div className="op-layout">
        <div style={{ gridArea: 'head' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary }}>
            {next ? `${ongoing ? '지금 출사 중' : '이번 출사'} · ${ongoing ? 'NOW' : dDayLabel(days)}` : '다음 출사'}
          </div>
          <h2 id="outing-paper-title" style={{
            margin: '4px 0 0', fontSize: 'clamp(24px, 3.4vw, 30px)', fontWeight: 800, letterSpacing: '-0.8px', lineHeight: 1.28, color: COLORS.text,
            wordBreak: 'keep-all',
          }}>
            {next ? <>{next.title},<br />뭘 찍고 싶어요?</> : <>다음 출사가<br />아직 없어요</>}
          </h2>
          {next && (
            <div style={{ marginTop: 6, fontSize: 13, color: COLORS.textSecondary }}>
              {next.startDateTime.slice(5, 10).replace('-', '.')} {hhmm(next.startDateTime)} · {next.location}
            </div>
          )}
        </div>

        <div style={{ gridArea: 'tools', alignSelf: 'start' }}>
          {next ? (
            <div style={{ marginTop: 2 }}>
              <div role="group" aria-label="장면 도장" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6 }}>
                {STAMPS.map((s) => (
                  <button key={s.key} type="button" className="op-tool" aria-label={`${s.label} 도장 찍기`}
                    disabled={stamps.length >= MAX_STAMPS}
                    onClick={() => update([...stamps, s.key])}
                    style={{
                      height: 62, borderRadius: 12, border: `1.5px solid ${COLORS.text}`, background: COLORS.surface, color: COLORS.text,
                      cursor: stamps.length >= MAX_STAMPS ? 'not-allowed' : 'pointer', opacity: stamps.length >= MAX_STAMPS ? 0.4 : 1,
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, padding: 0,
                    }}>
                    <StampIcon d={s.d} size={24} />
                    <span style={{ fontSize: 11, fontWeight: 700 }}>{s.label}</span>
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="op-tool" disabled={!stamps.length} onClick={() => update(stamps.slice(0, -1))} style={smallBtn(!stamps.length)}>되돌리기</button>
                <button type="button" className="op-tool" disabled={!stamps.length} onClick={() => update([])} style={smallBtn(!stamps.length)}>다 지우기</button>
                <span style={{ flex: 1 }} />
                <Link to={`/gatherings/${next.id}`} className="op-link" style={linkBtn}>출사 보기 →</Link>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textMuted }}>
                {stamps.length ? `찍고 싶은 장면 ${stamps.length}개 · 출사 날 상세 화면에서 다시 보여 줘요` : '도장을 눌러 종이를 채워 보세요'}
              </p>
            </div>
          ) : (
            <div style={{ marginTop: 2, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Link to="/gatherings" className="op-link" style={linkBtn}>
                {recruiting > 0 ? `모집 중인 출사 ${recruiting}개 보기 →` : '출사 모임 보기 →'}
              </Link>
            </div>
          )}
        </div>

        <div style={{ gridArea: 'paper' }}>
          <Paper seed={next?.id ?? 0} next={next} stamps={stamps} />
        </div>
      </div>
    </section>
  );
}

function Paper({ seed, next, stamps }: { seed: number; next: any; stamps: string[] }) {
  return (
    <div className="op-paper" style={{
      position: 'relative', borderRadius: 6, background: '#FAFAF7', border: '1px solid #E5E5E5',
      boxShadow: '0 2px 0 #EDEDED, 0 4px 0 #F5F5F5', overflow: 'hidden', order: 0,
    }}>
      <svg width="100%" height="100%" viewBox="0 0 352 260" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', inset: 0 }}>
        <path d={routePath(seed)} fill="none" stroke={COLORS.text} strokeWidth={2} strokeDasharray="6 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span aria-hidden="true" style={{ position: 'absolute', left: 'calc(8.5% - 6px)', bottom: 22, width: 12, height: 12, borderRadius: '50%', background: COLORS.text }} />
      <span aria-hidden="true" style={{
        position: 'absolute', right: 'calc(8.5% - 11px)', top: 23, width: 22, height: 22, borderRadius: '50%',
        border: `2px solid ${COLORS.text}`, background: '#FAFAF7', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 12, fontWeight: 800, color: COLORS.text, boxSizing: 'border-box',
      }}>{next ? '' : '?'}</span>
      {next && (
        <>
          <div style={{ position: 'absolute', left: 'calc(8.5% + 12px)', bottom: 18, fontSize: 12, fontWeight: 700, color: COLORS.text }}>
            {hhmm(next.startDateTime)} 출발
          </div>
          <div style={{ position: 'absolute', right: 'calc(8.5% + 18px)', top: 22, maxWidth: '46%', fontSize: 12, fontWeight: 700, color: COLORS.text, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {next.location}
          </div>
        </>
      )}
      <ul aria-label="찍고 싶은 장면" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {stamps.map((k, i) => {
          const s = STAMPS.find((x) => x.key === k);
          const [x, y, r] = SLOTS[i % SLOTS.length];
          if (!s) return null;
          return (
            <li key={`${k}-${i}`} className="op-stamp" style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100 + 6}%` }}>
              <div style={{
                transform: `rotate(${r}deg)`, padding: '5px 6px 3px', background: COLORS.surface, border: `1.5px solid ${COLORS.text}`, borderRadius: 10,
                display: 'flex', flexDirection: 'column', alignItems: 'center',
              }}>
                <StampIcon d={s.d} size={34} />
                <span style={{ fontSize: 11, fontWeight: 700, color: COLORS.text }}>{s.label}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function smallBtn(disabled: boolean): React.CSSProperties {
  return {
    height: 36, padding: '0 14px', borderRadius: 999, border: 'none', background: COLORS.fill, color: COLORS.text,
    fontSize: 13, fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1,
  };
}

const linkBtn: React.CSSProperties = {
  minHeight: 40, padding: '0 16px', borderRadius: 999, background: COLORS.primary, color: '#FFFFFF',
  fontSize: 14, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
};
