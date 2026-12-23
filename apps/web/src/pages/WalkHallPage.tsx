import React, { useEffect, useRef, useState } from 'react';
import { COLORS } from '../constants/colors';
import { hallCanRun, openHall } from '../utils/hallEngine';
import { trackEvent } from '../utils/analytics';
import { applyPageMeta } from '../utils/pageMeta';

const BACK = '/explore?tab=exhibitions';
const GROUND = '12,12,13';

type Step = 'intro' | 'loading' | 'inside' | 'failed';

/** 걸어 다니는 전시장(Godot). 들어간 뒤에는 화면에 아무것도 얹지 않는다 — 나가기도 전시장 메뉴 안에 있다 */
export default function WalkHallPage() {
  const box = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>('intro');
  const [got, setGot] = useState(0);

  useEffect(() => {
    if (!hallCanRun()) setStep('failed');
    return applyPageMeta({ title: '내 전시장 — Happiness', description: '가벽을 옮기고 사진을 걸어 전시를 만들고, 그 안을 걸어 다니며 봐요.', image: '/exhibitions/hall.jpg' });
  }, []);

  const enter = () => {
    setStep('loading');
    trackEvent('exhibition_enter', { kind: 'hall' });
    openHall(box.current!, {
      onProgress: setGot,
      onReady: () => setStep('inside'),
      onFail: () => setStep('failed'),
      // 방금 꾸민 것이 브라우저에 적힐 틈을 준 뒤, 엔진까지 모두 내려가게 페이지를 새로 연다
      onLeave: () => { setTimeout(() => window.location.assign(BACK), 400); },
    });
  };
  const percent = Math.floor(got * 100);

  return (
    <div style={{ position: 'fixed', inset: 0, background: `rgb(${GROUND})`, color: COLORS.darkText, overflow: 'hidden', wordBreak: 'keep-all' }}>
      <style>{`
        .hall-enter { min-height: 48px; padding: 0 28px; border: 0; border-radius: 999px; background: ${COLORS.darkAccent}; color: ${COLORS.darkOnAccent};
          font-family: inherit; font-size: 15px; font-weight: 700; line-height: 1; cursor: pointer; }
        .hall-link { min-height: 44px; padding: 0 12px; color: ${COLORS.darkText}; font-size: 14px; font-weight: 500; text-decoration: none; display: inline-flex; align-items: center; }
        .hall-link:hover { text-decoration: underline; text-underline-offset: 4px; }
        .hall-enter:focus-visible, .hall-link:focus-visible { outline: 2px solid ${COLORS.darkAccent}; outline-offset: 3px; }
      `}</style>
      <div ref={box} style={{
        position: 'absolute', top: 'env(safe-area-inset-top, 0px)', right: 'env(safe-area-inset-right, 0px)',
        bottom: 'env(safe-area-inset-bottom, 0px)', left: 'env(safe-area-inset-left, 0px)',
      }} />

      {step === 'inside' ? <a href={BACK} className="sr-only">전시 목록으로 나가기</a> : (
        <div style={{ position: 'absolute', inset: 0, background: `rgb(${GROUND})` }}>
          <img src="/exhibitions/hall.jpg" alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          <div style={{
            position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'flex-start',
            padding: '24px max(7vw, 24px) calc(env(safe-area-inset-bottom, 0px) + 9vh)',
            background: `linear-gradient(to top, rgba(${GROUND},0.94), rgba(${GROUND},0.6) 45%, rgba(${GROUND},0.1))`,
          }}>
            <h1 style={{ margin: 0, fontSize: 'clamp(40px, 7vw, 76px)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.1 }}>내 전시장</h1>
            <p style={{ margin: '14px 0 0', maxWidth: 440, fontSize: 16, lineHeight: 1.7 }}>
              {step === 'failed'
                ? '이 브라우저에서는 전시장을 열 수 없어요. 크롬이나 사파리 최신판으로 열어 주세요.'
                : '전시장을 걸어 다니며 작품을 봐요. 가벽을 옮기고 내 사진을 걸어 볼 수도 있어요.'}
            </p>
            {step !== 'failed' && (
              <p style={{ margin: '10px 0 0', maxWidth: 440, fontSize: 13, lineHeight: 1.65, opacity: 0.82 }}>
                처음 한 번 약 13MB를 내려받아요. 넣은 사진과 꾸민 전시는 이 브라우저에만 저장돼요.
              </p>
            )}
            {/* 진행 줄은 단추가 있던 자리에 그대로 — 글이 위아래로 움직이지 않게 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 26, minHeight: 48 }}>
              {step === 'intro' && <button type="button" className="hall-enter" onClick={enter}>들어가기</button>}
              {step === 'loading' && (
                <div style={{ width: 220 }}>
                  <div role="progressbar" aria-label="전시장 불러오기" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
                    style={{ height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.25)', overflow: 'hidden' }}>
                    <div style={{ width: '100%', height: '100%', background: COLORS.darkAccent, transform: `scaleX(${got})`, transformOrigin: 'left' }} />
                  </div>
                  <p style={{ margin: '10px 0 0', fontSize: 13 }}>{percent < 99 ? `불러오는 중 ${percent}%` : '전시장 불을 켜는 중'}</p>
                </div>
              )}
              <a href={BACK} className="hall-link">전시 목록으로</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
