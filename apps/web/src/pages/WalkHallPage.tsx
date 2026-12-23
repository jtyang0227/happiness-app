import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import { hallCanRun, openHall } from '../utils/hallEngine';
import { galleryApi } from '../services/galleryApi';
import useAuthStore from '../store/authStore';
import { trackEvent } from '../utils/analytics';
import { applyPageMeta } from '../utils/pageMeta';

const LIST = '/explore?tab=exhibitions';
const GROUND = '12,12,13';

type Step = 'intro' | 'loading' | 'inside' | 'failed';
/** 작가의 전시: 확인하는 중 · 볼 수 있음(작가 이름) · 닫혀 있음 · 서버에 못 물어봄 */
type Show = { state: 'asking' | 'closed' | 'error' } | { state: 'open'; name: string };

/** 걸어 다니는 전시장(Godot) — /exhibitions/hall은 내 전시장, /portfolio/:profileName/gallery는 그 작가가 공개한 전시. 들어간 뒤에는 화면에 아무것도 얹지 않는다 — 나가기도 전시장 메뉴 안에 있다 */
export default function WalkHallPage() {
  const box = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>('intro');
  const [got, setGot] = useState(0);
  const { profileName = '' } = useParams();
  const [show, setShow] = useState<Show>({ state: 'asking' });
  const [asked, setAsked] = useState(0);
  const signedIn = useAuthStore(s => !!s.refreshToken);

  const back = profileName ? `/portfolio/${encodeURIComponent(profileName)}` : LIST;
  const title = !profileName ? '내 전시장' : show.state === 'open' ? `${show.name}의 전시` : '작가의 전시';

  useEffect(() => { if (!hallCanRun()) setStep('failed'); }, []);
  useEffect(() => applyPageMeta({
    title: `${title} — Happiness`,
    description: profileName ? '전시장을 걸어 다니며 작품을 봐요.' : '가벽을 옮기고 사진을 걸어 전시를 만들고, 그 안을 걸어 다니며 봐요.',
    image: '/exhibitions/hall.jpg',
  }), [title, profileName]);

  // 13MB를 받기 전에 문을 연 전시인지 먼저 본다
  useEffect(() => {
    if (!profileName) return undefined;
    let gone = false;
    setShow({ state: 'asking' });
    galleryApi.getPublic(profileName).then(
      g => { if (!gone) setShow({ state: 'open', name: g.owner.name }); },
      e => { if (!gone) setShow({ state: e?.response?.status === 404 ? 'closed' : 'error' }); },
    );
    return () => { gone = true; };
  }, [profileName, asked]);

  const enter = () => {
    setStep('loading');
    trackEvent('exhibition_enter', { kind: 'hall' });
    openHall(box.current!, {
      onProgress: setGot,
      onReady: () => setStep('inside'),
      onFail: () => setStep('failed'),
      // 방금 꾸민 것이 브라우저에 적힐 틈을 준 뒤, 엔진까지 모두 내려가게 페이지를 새로 연다
      onLeave: () => { setTimeout(() => window.location.assign(back), 400); },
      // 로그인하고 나면 전시장으로 돌아온다
      onLogin: () => {
        setTimeout(() => window.location.assign('/login?next=/exhibitions/hall'), 400);
      },
    }, profileName);
  };
  const percent = Math.floor(got * 100);
  const ready = !profileName || show.state === 'open';
  const about = step === 'failed' ? '이 브라우저에서는 전시장을 열 수 없어요. 크롬이나 사파리 최신판으로 열어 주세요.'
    : !profileName ? '전시장을 걸어 다니며 작품을 봐요. 가벽을 옮기고 내 사진을 걸어 볼 수도 있어요.'
      : show.state === 'closed' ? '아직 문을 열지 않은 전시장이에요.'
        : show.state === 'error' ? '전시를 불러오지 못했어요. 잠시 뒤에 다시 시도해 주세요.'
          : '전시장을 걸어 다니며 작품을 봐요. 작품을 누르면 앞으로 걸어가요.';
  const small = profileName ? '처음 한 번 약 13MB를 내려받아요.'
    : signedIn ? '처음 한 번 약 13MB를 내려받아요. 꾸민 전시는 이 브라우저에 남고, 전시장 메뉴의 "서버 저장"으로 저장하거나 공개할 수 있어요.'
      : '처음 한 번 약 13MB를 내려받아요. 꾸민 전시는 이 브라우저에 남고, 로그인하면 서버에 저장하고 공개할 수 있어요.';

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

      {step === 'inside' ? <a href={back} className="sr-only">{profileName ? '작가 페이지로 나가기' : '전시 목록으로 나가기'}</a> : (
        <div style={{ position: 'absolute', inset: 0, background: `rgb(${GROUND})` }}>
          <img src="/exhibitions/hall.jpg" alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          <div style={{
            position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'flex-start',
            padding: '24px max(7vw, 24px) calc(env(safe-area-inset-bottom, 0px) + 9vh)',
            background: `linear-gradient(to top, rgba(${GROUND},0.94), rgba(${GROUND},0.6) 45%, rgba(${GROUND},0.1))`,
          }}>
            <h1 style={{ margin: 0, fontSize: 'clamp(40px, 7vw, 76px)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.1 }}>{title}</h1>
            <p style={{ margin: '14px 0 0', maxWidth: 440, fontSize: 16, lineHeight: 1.7 }}>
              {about}
            </p>
            {step !== 'failed' && ready && (
              <p style={{ margin: '10px 0 0', maxWidth: 440, fontSize: 13, lineHeight: 1.65, opacity: 0.82 }}>
                {small}
              </p>
            )}
            {/* 진행 줄은 단추가 있던 자리에 그대로 — 글이 위아래로 움직이지 않게 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 26, minHeight: 48 }}>
              {step === 'intro' && ready && <button type="button" className="hall-enter" onClick={enter}>들어가기</button>}
              {step === 'intro' && !ready && show.state === 'error' && (
                <button type="button" className="hall-enter" onClick={() => setAsked(n => n + 1)}>다시 시도</button>
              )}
              {step === 'loading' && (
                <div style={{ width: 220 }}>
                  <div role="progressbar" aria-label="전시장 불러오기" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
                    style={{ height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.25)', overflow: 'hidden' }}>
                    <div style={{ width: '100%', height: '100%', background: COLORS.darkAccent, transform: `scaleX(${got})`, transformOrigin: 'left' }} />
                  </div>
                  <p style={{ margin: '10px 0 0', fontSize: 13 }}>{percent < 99 ? `불러오는 중 ${percent}%` : '전시장 불을 켜는 중'}</p>
                </div>
              )}
              <a href={back} className="hall-link">{profileName ? '작가 페이지로' : '전시 목록으로'}</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
