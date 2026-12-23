import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import { openSpringRoom, type Visit } from '../exhibitions/spring/visit';
import { trackEvent } from '../utils/analytics';
import { applyPageMeta } from '../utils/pageMeta';

const BACK = '/explore?tab=exhibitions';
const GROUND = '#020B0B';   // 방이 그려지기 전에도 같은 어둠

/**
 * 솟는 물 (/exhibitions/spring-water, 공개) — 걸어서 보는 전시 "숨골"의 첫 방.
 * 그리기·걷기·소리는 exhibitions/spring, 여기는 안내와 버튼만 맡는다.
 */
export default function SpringWaterPage() {
  const host = useRef<HTMLDivElement>(null);
  const visit = useRef<Visit | null>(null);
  const [failed, setFailed] = useState(false);
  const [inside, setInside] = useState(false);
  const [hint, setHint] = useState(true);
  const [touring, setTouring] = useState(false);
  const [sound, setSound] = useState(true);

  useEffect(() => applyPageMeta({
    title: '솟는 물 | Happiness 전시',
    description: '땅속으로 스민 비가 다시 솟는 방. 로그인 없이 걸어서 보는 전시.',
  }), []);

  useEffect(() => {
    try {
      visit.current = openSpringRoom(host.current!, setTouring);
    } catch {
      setFailed(true);
    }
    return () => { visit.current?.close(); visit.current = null; };
  }, []);

  useEffect(() => {
    if (!inside) return undefined;
    const t = setTimeout(() => setHint(false), 9000);
    return () => clearTimeout(t);
  }, [inside]);

  const enter = () => {
    visit.current?.enter();
    setInside(true);
    trackEvent('exhibition_enter', { kind: 'spring-water' });
  };
  const toggleSound = () => { visit.current?.sound(!sound); setSound(!sound); };

  return (
    <div style={{ position: 'fixed', inset: 0, background: GROUND, color: COLORS.darkText, overflow: 'hidden', wordBreak: 'keep-all' }}>
      <style>{`
        .sw-btn { min-height: 44px; padding: 0 12px; border: 0; background: none; color: ${COLORS.darkText}; font-family: inherit; font-size: 14px; font-weight: 500; line-height: 1;
          cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
        .sw-btn:hover { color: ${COLORS.darkAccent}; text-decoration: underline; text-underline-offset: 4px; }
        .sw-enter { min-height: 48px; padding: 0 28px; border: 0; border-radius: 999px; background: ${COLORS.darkAccent}; color: ${COLORS.darkOnAccent};
          font-family: inherit; font-size: 15px; font-weight: 700; line-height: 1; cursor: pointer; }
        .sw-btn:focus-visible, .sw-enter:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: 3px; }
        .sw-hint { transition: opacity 1.6s; }
        @media (pointer: coarse) { .sw-keys { display: none; } }
        @media (prefers-reduced-motion: reduce) { .sw-hint { transition: none; } }
      `}</style>
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />

      {!inside ? (
        <div style={{
          position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'flex-start',
          padding: '24px max(7vw, 24px) calc(env(safe-area-inset-bottom, 0px) + 9vh)',
          background: 'linear-gradient(to top, rgba(2,11,11,0.88), rgba(2,11,11,0.25) 60%, transparent)',
        }}>
          <h1 style={{ margin: 0, fontSize: 'clamp(40px, 7vw, 76px)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.1 }}>솟는 물</h1>
          <p style={{ margin: '14px 0 26px', maxWidth: 440, fontSize: 16, lineHeight: 1.7 }}>
            {failed
              ? '이 브라우저에서는 3D 화면을 열 수 없어요. 크롬이나 사파리 최신판으로 열어 주세요.'
              : '땅속으로 스민 비가 다시 솟는 방. 걸을 때마다 물결이 번져 벽까지 올라요. 소리를 켜고 들어오세요.'}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {!failed && <button type="button" className="sw-enter" onClick={enter}>들어가기</button>}
            <Link to={BACK} className="sw-btn">전시 목록으로</Link>
          </div>
        </div>
      ) : (
        <>
          <div aria-hidden="true" style={{ position: 'absolute', inset: 'auto 0 0', height: 150, pointerEvents: 'none', background: 'linear-gradient(to top, rgba(2,11,11,0.8), transparent)' }} />
          <p className="sw-hint" style={{
            position: 'absolute', left: 0, right: 0, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 68px)', margin: 0, padding: '0 24px',
            textAlign: 'center', fontSize: 15, lineHeight: 1.6, pointerEvents: 'none', opacity: hint ? 1 : 0,
          }}>바닥을 누르면 걸어가고, 끌면 둘러봐요.<span className="sw-keys"> 방향키로도 걸을 수 있어요.</span></p>
          <div style={{
            position: 'absolute', left: 8, right: 8, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)', display: 'flex', alignItems: 'center',
          }}>
            <Link to={BACK} className="sw-btn" style={{ marginRight: 'auto' }}>나가기</Link>
            <button type="button" className="sw-btn" onClick={() => visit.current?.toggleTour()}>{touring ? '자동 관람 멈추기' : '자동 관람'}</button>
            <button type="button" className="sw-btn" onClick={toggleSound}>{sound ? '소리 끄기' : '소리 켜기'}</button>
          </div>
        </>
      )}
    </div>
  );
}
