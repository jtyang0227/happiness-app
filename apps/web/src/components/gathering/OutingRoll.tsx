import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import AddToCalendarButton from '../calendar/AddToCalendarButton';
import {
  ROLL_STEPS, localTodayKey, paperSummary, readPaper, readRoll, rollStep, writeRoll,
} from '../../utils/outingRoll';

/**
 * 출사 상세 "출사 한 롤" (시안 F, DESIGN_PROMPT_outing-paper-roll.md).
 * 신청 → 확정 → 당일 → 사진 → 앨범 → 내 작업 6컷을 필름 띠로 보여 주고, 지금 컷의 할 일 버튼 하나를 둔다.
 */
type Props = {
  gathering: any;
  joined: boolean;
  waiting: boolean;
  calendarEvent: any;
  onJoin: () => void;
  /** 피드가 다른 탭에 있을 때 — 탭을 바꾼 뒤 피드로 */
  onGoFeed?: () => void;
};

const FRAME_W = 112;
const FRAME_GAP = 10;

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

export default function OutingRoll({ gathering, joined, waiting, calendarEvent, onJoin, onGoFeed }: Props) {
  const id = gathering.id;
  const [progress, setProgress] = useState(() => readRoll(id));
  const [paper, setPaper] = useState<string[]>([]);
  const [stripW, setStripW] = useState(0);
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setProgress(readRoll(id)); setPaper(readPaper(id)); }, [id]);
  useEffect(() => {
    const el = stripRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setStripW(el.clientWidth));
    ro.observe(el);
    setStripW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const at = rollStep(gathering, joined, progress, localTodayKey());
  const developed = at >= ROLL_STEPS.length;
  const center = Math.min(at, ROLL_STEPS.length - 1);
  const scenes = paperSummary(paper);
  const save = (p: typeof progress) => { setProgress(p); writeRoll(id, p); };

  const cur = (() => {
    const sceneLine = scenes ? ` 종이에 찍은 장면: ${scenes}.` : '';
    switch (developed ? 6 : at) {
      case 0: return { t: '참여 신청', b: `정원 ${gathering.maxParticipants}명 중 ${gathering.participantCount ?? 0}명이 신청했어요.`, action: <ActionButton onClick={onJoin}>참여할게요</ActionButton> };
      case 1: return waiting
        ? { t: '대기 중', b: '자리가 나면 바로 참여로 바뀌고 알림이 와요.', action: null }
        : { t: '참여 확정', b: '집합 시각과 장소를 캘린더에 넣어 두세요. 바뀌면 알림이 와요.', action: <AddToCalendarButton event={calendarEvent} label="캘린더에 추가" /> };
      case 2: return { t: '출사 당일', b: `오늘이에요. 도착하면 현장 모드를 켜요.${sceneLine}`, action: <ActionButton onClick={() => scrollToId('gathering-field')}>현장 모드 보기</ActionButton> };
      case 3: return { t: '오늘 찍은 사진', b: `여기 올린 사진이 이 출사 앨범에 모여요.${sceneLine}`, action: <ActionButton onClick={() => (onGoFeed ? onGoFeed() : scrollToId('gathering-feed'))}>사진 올리러 가기</ActionButton> };
      case 4: return { t: '앨범 · 베스트 3장', b: '참여자 사진이 앨범에 모였어요. 마음에 드는 3장에 투표해요.', action: <ActionLink to={`/gatherings/${id}/album`} onClick={() => save({ ...progress, album: true })}>앨범 보기</ActionLink> };
      case 5: return { t: '작업으로 남기기', b: '이 출사에서 찍은 내 사진을 하나의 작업으로 묶어 포트폴리오에 남겨요.', action: <ActionLink to={`/series?new=1&title=${encodeURIComponent(gathering.title)}`} onClick={() => save({ ...progress, work: true })}>작업으로 묶기</ActionLink> };
      default: return { t: '한 롤 다 찍었어요', b: '이 출사는 앨범과 내 작업에 남았어요. 다음 출사는 모임에서 골라요.', action: <ActionLink to="/gatherings">다음 출사 찾기</ActionLink> };
    }
  })();

  const offset = stripW ? stripW / 2 - FRAME_W / 2 - center * (FRAME_W + FRAME_GAP) : 0;

  return (
    <section aria-labelledby="outing-roll-title" style={{ marginBottom: 20 }}>
      <style>{`
        .or-strip { transition: transform .35s cubic-bezier(.3,1.2,.5,1); }
        @keyframes orStamp { 0% { transform: rotate(-14deg) scale(2); opacity: 0; } 70% { transform: rotate(-14deg) scale(.9); opacity: 1; } 100% { transform: rotate(-14deg) scale(1); } }
        .or-stamp { animation: orStamp .35s ease both; }
        .or-act:focus-visible { outline: 3px solid ${COLORS.primary}; outline-offset: 2px; }
        .or-act:hover { background: ${COLORS.primaryDark}; }
        @media (prefers-reduced-motion: reduce) { .or-strip { transition: none; } .or-stamp { animation: none; transform: rotate(-14deg); } }
      `}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 }}>
        <h2 id="outing-roll-title" style={{ margin: 0, fontSize: 16, fontWeight: 800, color: COLORS.text }}>출사 한 롤</h2>
        <span aria-label={developed ? '현상 완료' : `${ROLL_STEPS.length}컷 중 ${at + 1}번째`} style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 18, fontWeight: 800, color: COLORS.text, fontVariantNumeric: 'tabular-nums' }}>
          {developed ? ROLL_STEPS.length : at + 1}/{ROLL_STEPS.length}
        </span>
      </div>

      <div ref={stripRef} style={{ position: 'relative', height: 132, borderRadius: 10, background: '#111111', overflow: 'hidden' }}>
        <div aria-hidden="true" style={sprockets('top')} />
        <div aria-hidden="true" style={sprockets('bottom')} />
        <ol className="or-strip" style={{
          position: 'absolute', top: 24, left: 0, display: 'flex', gap: FRAME_GAP, margin: 0, padding: 0, listStyle: 'none',
          transform: `translateX(${offset}px)`,
        }}>
          {ROLL_STEPS.map((label, i) => {
            const done = i < at;
            const now = i === at;
            return (
              <li key={label} aria-current={now ? 'step' : undefined} style={{
                width: FRAME_W, height: 84, flexShrink: 0, borderRadius: 6, boxSizing: 'border-box', padding: '8px 10px',
                display: 'flex', flexDirection: 'column',
                ...(now ? { background: '#FFFFFF', color: '#111111' }
                  : done ? { background: '#3A3A3A', color: '#FFFFFF' }
                    : { background: 'transparent', color: '#9A9A9A', border: '1.5px dashed #555555' }),
              }}>
                <span style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 11, opacity: 0.75 }}>{String(i + 1).padStart(2, '0')}A</span>
                <span style={{ marginTop: 'auto', fontSize: 15, fontWeight: 800 }}>{label}</span>
                <span style={{ fontSize: 11, opacity: 0.85, minHeight: 14 }}>{done ? '찍음' : now ? '지금' : ''}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div style={{ position: 'relative', marginTop: 12, padding: 16, borderRadius: 16, background: COLORS.fill }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: COLORS.textSecondary }}>{developed ? '다 찍었어요' : '지금 컷'}</div>
        <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, marginTop: 4, paddingRight: developed ? 100 : 0 }}>{cur.t}</div>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.55 }}>{cur.b}</p>
        {cur.action && <div style={{ marginTop: 12 }}>{cur.action}</div>}
        {developed && (
          <div className="or-stamp" aria-hidden="true" style={{
            position: 'absolute', right: 14, top: 12, padding: '5px 10px', border: `3px solid ${COLORS.text}`, borderRadius: 8,
            background: COLORS.surface, color: COLORS.text, fontSize: 14, fontWeight: 900, letterSpacing: 2, transform: 'rotate(-14deg)',
          }}>현상 완료</div>
        )}
      </div>
    </section>
  );
}

function sprockets(side: 'top' | 'bottom'): React.CSSProperties {
  return {
    position: 'absolute', left: 0, right: 0, [side]: 7, height: 9,
    background: 'repeating-linear-gradient(90deg, transparent 0 10px, rgba(255,255,255,0.85) 10px 22px, transparent 22px 32px)',
  } as React.CSSProperties;
}

const actionStyle: React.CSSProperties = {
  width: '100%', minHeight: 48, borderRadius: 12, border: 'none', background: COLORS.primary, color: '#FFFFFF',
  fontSize: 15, fontWeight: 700, cursor: 'pointer', textDecoration: 'none',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
};

function ActionButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" className="or-act" onClick={onClick} style={actionStyle}>{children}</button>;
}
function ActionLink({ to, onClick, children }: { to: string; onClick?: () => void; children: React.ReactNode }) {
  return <Link to={to} className="or-act" onClick={onClick} style={actionStyle}>{children}</Link>;
}
