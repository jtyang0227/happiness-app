import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import type { Visit } from '../../exhibitions/walkthrough';
import { trackEvent } from '../../utils/analytics';

const BACK = '/explore?tab=exhibitions';

interface Props {
  /** 분석에 남는 방 이름 */
  kind: string;
  title: string;
  lead: string;
  /** 방이 그려지기 전에도 같은 어둠 — 'r,g,b' */
  ground: string;
  /** 방을 연다. WebGL을 못 쓰면 예외를 던진다 */
  open(host: HTMLElement, onTour: (on: boolean) => void): Visit;
  /** 이 방에서만 되는 일 한 문장 — 걷는 법 안내 뒤에 붙는다 */
  tip?: string;
  /** 안내 화면 본문 아래 작은 글(출처 등) */
  note?: React.ReactNode;
  /** 방 안에서 아래에 뜨는 한 줄 */
  caption?: string;
  /** 방 안에서 버튼으로 여는 설명 */
  about?: { label: string; body: React.ReactNode };
}

/** 걸어서 보는 방의 화면 틀 — 안내, 들어가기, 아래 버튼 줄. 그리기·걷기·소리는 exhibitions/<방>이 맡는다 */
export default function WalkRoom({ kind, title, lead, ground, open, tip, note, caption, about }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const visit = useRef<Visit | null>(null);
  const opener = useRef(open);
  const [failed, setFailed] = useState(false);
  const [inside, setInside] = useState(false);
  const [hint, setHint] = useState(true);
  const [touring, setTouring] = useState(false);
  const [sound, setSound] = useState(true);
  const [reading, setReading] = useState(false);
  const [canFill, setCanFill] = useState(false);
  const [filled, setFilled] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [canWear, setCanWear] = useState(false);
  const [refused, setRefused] = useState(false);

  const begin = () => {
    if (visit.current) return true;
    try {
      visit.current = opener.current(host.current!, setTouring);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  };

  useEffect(() => {
    // 방을 짓는 동안 화면이 잠깐 멈춘다 — 안내 글과 단추를 먼저 그린 다음에 짓는다
    let here = true;
    let later: ReturnType<typeof setTimeout>;
    const painted = requestAnimationFrame(() => {
      later = setTimeout(() => {
        // VR 헤드셋 브라우저에서만 헤드셋으로 들어가는 단추가 보인다
        if (begin()) visit.current!.headsetReady().then((yes) => { if (here) setCanWear(yes); });
      });
    });
    return () => { here = false; cancelAnimationFrame(painted); clearTimeout(later); visit.current?.close(); visit.current = null; };
  }, []);

  useEffect(() => {
    if (!inside) return undefined;
    const t = setTimeout(() => setHint(false), 9000);
    return () => clearTimeout(t);
  }, [inside]);

  // 화면 가득 보기 — 마우스로 보는 화면에서만(휴대폰 사파리는 이 기능이 없다)
  useEffect(() => {
    setCanFill(!!document.fullscreenEnabled && !matchMedia('(pointer: coarse)').matches);
    const changed = () => setFilled(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', changed);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  // 자동 관람 중에는 손을 대지 않으면 아래 단추가 물러난다. 움직이거나 누르면 다시 나온다
  useEffect(() => {
    if (!inside || !touring || reading) { setQuiet(false); return undefined; }
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setQuiet(false);
      clearTimeout(t);
      t = setTimeout(() => setQuiet(true), 6000);
    };
    wake();
    const kinds = ['pointermove', 'pointerdown', 'keydown'] as const;
    kinds.forEach(k => addEventListener(k, wake));
    return () => { clearTimeout(t); kinds.forEach(k => removeEventListener(k, wake)); };
  }, [inside, touring, reading]);

  useEffect(() => {
    if (!reading) return undefined;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setReading(false); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [reading]);

  const enter = () => {
    if (!begin()) return;
    visit.current!.enter();
    setInside(true);
    trackEvent('exhibition_enter', { kind });
  };
  // 헤드셋은 누른 순간에만 켤 수 있다 — 소리도 같은 순간에 켠다
  const wear = async () => {
    if (!inside) enter();
    const ok = await visit.current?.headset();
    setRefused(!ok);
    if (!ok) setTimeout(() => setRefused(false), 6000);
    if (ok) trackEvent('exhibition_headset', { kind });
  };
  const toggleSound = () => { visit.current?.sound(!sound); setSound(!sound); };
  const toggleFill = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  const line: React.CSSProperties = {
    position: 'absolute', left: 0, right: 0, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 68px)', margin: 0, padding: '0 24px',
    textAlign: 'center', fontSize: 15, lineHeight: 1.6, pointerEvents: 'none',
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: `rgb(${ground})`, color: COLORS.darkText, overflow: 'hidden', wordBreak: 'keep-all' }}>
      <style>{`
        .sw-btn { min-height: 44px; padding: 0 12px; border: 0; background: none; color: ${COLORS.darkText}; font-family: inherit; font-size: 14px; font-weight: 500; line-height: 1;
          cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; white-space: nowrap; }
        .sw-btn:hover { color: ${COLORS.darkAccent}; text-decoration: underline; text-underline-offset: 4px; }
        .sw-enter { min-height: 48px; padding: 0 28px; border: 0; border-radius: 999px; background: ${COLORS.darkAccent}; color: ${COLORS.darkOnAccent};
          font-family: inherit; font-size: 15px; font-weight: 700; line-height: 1; cursor: pointer; }
        .sw-btn:focus-visible, .sw-enter:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: 3px; }
        .sw-hint { transition: opacity 1.6s; }
        .sw-bar, .sw-shade { transition: opacity 1.2s; }
        .sw-quiet { opacity: 0; }
        .sw-bar.sw-quiet:has(:focus-visible) { opacity: 1; }
        @media (pointer: coarse) { .sw-keys { display: none; } }
        @media (max-width: 420px) { .sw-btn { padding: 0 8px; font-size: 13px; } }
        @media (prefers-reduced-motion: reduce) { .sw-hint, .sw-bar, .sw-shade { transition: none; } }
      `}</style>
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />

      {!inside ? (
        <div style={{
          position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'flex-start',
          padding: '24px max(7vw, 24px) calc(env(safe-area-inset-bottom, 0px) + 9vh)',
          background: `linear-gradient(to top, rgba(${ground},0.88), rgba(${ground},0.25) 60%, transparent)`,
        }}>
          <h1 style={{ margin: 0, fontSize: 'clamp(40px, 7vw, 76px)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.1 }}>{title}</h1>
          <p style={{ margin: '14px 0 0', maxWidth: 440, fontSize: 16, lineHeight: 1.7 }}>
            {failed ? '이 브라우저에서는 3D 화면을 열 수 없어요. 크롬이나 사파리 최신판으로 열어 주세요.' : lead}
          </p>
          {note && <p style={{ margin: '10px 0 0', maxWidth: 440, fontSize: 13, lineHeight: 1.65, opacity: 0.82 }}>{note}</p>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 26 }}>
            {!failed && <button type="button" className="sw-enter" onClick={enter}>들어가기</button>}
            {!failed && canWear && <button type="button" className="sw-btn" onClick={wear}>VR로 들어가기</button>}
            <Link to={BACK} className="sw-btn">전시 목록으로</Link>
          </div>
        </div>
      ) : (
        <>
          <div aria-hidden="true" className={`sw-shade${quiet ? ' sw-quiet' : ''}`} style={{ position: 'absolute', inset: 'auto 0 0', height: 150, pointerEvents: 'none', background: `linear-gradient(to top, rgba(${ground},0.8), transparent)` }} />
          <p className="sw-hint" style={{ ...line, opacity: hint ? 1 : 0 }}>
            바닥을 누르면 걸어가고, 끌면 둘러봐요.{tip && ` ${tip}`}<span className="sw-keys"> 방향키로도 걸을 수 있어요.</span>
          </p>
          {refused && <p role="status" style={{ ...line, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 100px)' }}>헤드셋을 켜지 못했어요. 화면으로 계속 볼 수 있어요.</p>}
          {caption !== undefined && (
            <p className="sw-hint" aria-live="polite" style={{ ...line, opacity: hint || reading || !caption ? 0 : 1 }}>{caption}</p>
          )}
          {about && reading && (
            <div role="dialog" aria-label={about.label} style={{
              position: 'absolute', left: 12, right: 12, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 62px)', maxWidth: 520, margin: '0 auto',
              maxHeight: '70%', display: 'flex', flexDirection: 'column', padding: '20px 22px 8px', borderRadius: 12, background: `rgba(${ground},0.94)`, fontSize: 14, lineHeight: 1.7,
            }}>
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>{about.body}</div>
              <button type="button" className="sw-btn" style={{ marginLeft: -12, alignSelf: 'flex-start', flexShrink: 0 }} onClick={() => setReading(false)}>닫기</button>
            </div>
          )}
          <div className={`sw-bar${quiet ? ' sw-quiet' : ''}`} style={{
            position: 'absolute', left: 8, right: 8, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)', display: 'flex', alignItems: 'center',
          }}>
            <Link to={BACK} className="sw-btn" style={{ marginRight: 'auto' }}>나가기</Link>
            {about && <button type="button" className="sw-btn" aria-expanded={reading} onClick={() => setReading(!reading)}>{about.label}</button>}
            <button type="button" className="sw-btn" onClick={() => visit.current?.toggleTour()}>{touring ? '자동 관람 멈추기' : '자동 관람'}</button>
            <button type="button" className="sw-btn" onClick={toggleSound}>{sound ? '소리 끄기' : '소리 켜기'}</button>
            {canWear && <button type="button" className="sw-btn" onClick={wear}>VR로 보기</button>}
            {canFill && <button type="button" className="sw-btn" onClick={toggleFill}>{filled ? '전체 화면 끄기' : '전체 화면'}</button>}
          </div>
        </>
      )}
    </div>
  );
}
