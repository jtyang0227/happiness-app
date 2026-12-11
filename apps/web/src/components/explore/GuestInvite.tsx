import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import { toast } from '../../utils/toast';
import { trackEvent } from '../../utils/analytics';
import {
  INVITE_WHATS, INVITE_WHENS, parseInvite, inviteCode, inviteWhenText,
} from '../../utils/guestInvite';

/**
 * 로그인 전 둘러보기 첫 화면 — "출사 초대장 만들기" (DESIGN_PROMPT_guest-invite.md, 최종안 1).
 * 칩 두 번(무엇·언제)으로 해피가 초대장을 바로 그려 준다. 가입 전에 내 결과물이 먼저 생기고,
 * "이 초대장으로 모임 열기"는 로그인(가입) 뒤 모임 만들기 폼에 그대로 채워진다.
 * 링크 보내기는 /explore?invite=night.sat — 받은 사람도 같은 초대장을 본다.
 */

const SPRING = 'cubic-bezier(.3,1.3,.5,1)';

export default function GuestInvite({ initial }: { initial?: string | null }) {
  const start = parseInvite(initial);
  const [whatKey, setWhatKey] = useState(start?.what.key || INVITE_WHATS[0].key);
  const [whenKey, setWhenKey] = useState(start?.when.key || INVITE_WHENS[0].key);
  const [bump, setBump] = useState(0);
  const [recruiting, setRecruiting] = useState<any[]>([]);
  const what = INVITE_WHATS.find(w => w.key === whatKey)!;
  const when = INVITE_WHENS.find(w => w.key === whenKey)!;
  const code = inviteCode(what, when);
  const whenText = useMemo(() => inviteWhenText(when), [when]);

  useEffect(() => {
    let alive = true;
    gatheringApi.list({ status: 'RECRUITING', page: 0, size: 3 })
      .then((res: any) => { if (alive) setRecruiting(Array.isArray(res?.content) ? res.content.slice(0, 3) : []); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const pick = (fn: () => void) => { fn(); setBump(b => b + 1); };

  const share = async () => {
    const url = `${window.location.origin}/explore?invite=${code}`;
    const text = `${what.title.replace(/\n/g, ' ')} · ${whenText}`;
    trackEvent('invite_share', { kind: code });
    try {
      if (navigator.share) { await navigator.share({ title: '출사 초대장', text, url }); return; }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast('초대장 링크를 복사했어요');
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast('링크를 복사하지 못했어요', { kind: 'error' });
    }
  };

  const chip = (on: boolean) => ({
    minHeight: 40, padding: '0 15px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
    fontSize: 14, fontWeight: 700, border: `1.5px solid ${on ? COLORS.primary : '#DDDDDD'}`,
    background: on ? COLORS.primary : '#FFFFFF', color: on ? '#FFFFFF' : COLORS.text,
  } as React.CSSProperties);

  return (
    <section aria-labelledby="guest-invite-title" style={{ maxWidth: 1080, margin: '0 auto', padding: '16px 16px 8px' }}>
      <style>{`
        .gi-top { display: none; }
        @media (max-width: 767px) { .gi-top { display: flex; } }
        .gi-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 420px); gap: 56px; align-items: center; }
        @media (max-width: 1023px) { .gi-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; max-width: 560px; margin: 0 auto; } }
        .gi-chip:focus-visible, .gi-btn:focus-visible { outline: 3px solid ${COLORS.primary}; outline-offset: 3px; }
        .gi-chip:active, .gi-btn:active { transform: scale(0.97); }
        .gi-btn { transition: transform .15s ease, background .15s ease; }
        .gi-btn-ghost:hover { background: ${COLORS.fill} !important; }
        @keyframes giPop { 0% { transform: rotate(-1.2deg) scale(0.96); } 100% { transform: rotate(-1.2deg) scale(1); } }
        .gi-poster { animation: giPop .35s ${SPRING}; }
        @media (max-width: 1023px) { .gi-order-poster { order: 2; } .gi-order-actions { order: 3; } .gi-order-note { order: 4; }
          .gi-order-actions, .gi-order-note { max-width: none !important; } }
        @media (max-width: 1023px) { .gi-left { display: contents !important; } }
        /* 휴대폰: 브라우저 주소창·아래 탭을 빼고 남는 높이(아이폰 약 600px) 안에 '모임 열기'까지 보이게 줄인다 */
        @media (max-width: 767px) {
          .gi-grid { gap: 12px; }
          .gi-sub { font-size: 14px !important; margin-top: 6px !important; }
          .gi-chip { min-height: 36px !important; padding: 0 13px !important; }
          .gi-poster { padding: 16px !important; gap: 8px !important; border-radius: 18px !important; }
          .gi-poster-title { font-size: 22px !important; }
          .gi-swatch { height: 10px !important; }
          .gi-poster-foot { padding-top: 8px !important; }
          /* 화면이 짧으면(아이폰 SE 등) 버튼 줄이 아래 탭 바로 위에 붙어 있다가 제자리에 오면 멈춘다 */
          .gi-order-actions { flex-direction: row !important; max-width: none !important; position: sticky; z-index: 5;
            bottom: calc(74px + env(safe-area-inset-bottom)); background: #FFFFFF; padding: 8px 16px 16px; margin: -4px -16px 0; }
          .gi-order-note { margin-top: -12px !important; }
          .gi-cta { flex: 1 1 160px; min-height: 48px !important; font-size: 14px !important; }
          .gi-share { flex: 0 0 auto; min-height: 48px !important; padding: 0 16px !important; }
          .gi-long { display: none; }
        }
        @media (prefers-reduced-motion: reduce) { .gi-poster { animation: none; } .gi-chip:active, .gi-btn:active { transform: none; } }
      `}</style>

      <div className="gi-top" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: COLORS.text, letterSpacing: '-0.3px' }}>Happiness</div>
        <Link to="/login" style={{
          minHeight: 36, padding: '0 14px', borderRadius: 999, background: COLORS.fill, color: COLORS.text,
          fontSize: 13, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
        }}>로그인</Link>
      </div>

      <div className="gi-grid">
        <div className="gi-left" style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <div>
            <h1 id="guest-invite-title" className="gi-h1" style={{
              margin: 0, fontSize: 'clamp(24px, 4.2vw, 46px)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.3, color: COLORS.text,
              wordBreak: 'keep-all',
            }}>같이 찍으러 갈 사람,<br />초대장부터 만들어 봐요</h1>
            <p className="gi-sub" style={{ margin: '8px 0 0', fontSize: 15, lineHeight: 1.6, color: COLORS.textSecondary, wordBreak: 'keep-all' }}>
              두 번 고르면 도우미 해피가 초대장을 그려 줘요.
            </p>
          </div>

          <div role="group" aria-label="무엇을 찍을까요" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: COLORS.textSecondary, width: 32 }}>무엇</span>
            {INVITE_WHATS.map(w => (
              <button key={w.key} type="button" className="gi-chip gi-btn" aria-pressed={w.key === whatKey}
                onClick={() => pick(() => setWhatKey(w.key))} style={chip(w.key === whatKey)}>{w.label}</button>
            ))}
          </div>
          <div role="group" aria-label="언제 갈까요" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: COLORS.textSecondary, width: 32 }}>언제</span>
            {INVITE_WHENS.map(w => (
              <button key={w.key} type="button" className="gi-chip gi-btn" aria-pressed={w.key === whenKey}
                onClick={() => pick(() => setWhenKey(w.key))} style={chip(w.key === whenKey)}>{w.label}</button>
            ))}
          </div>

          <div className="gi-order-actions" style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 420 }}>
            <Link to={`/gatherings/new?invite=${code}`} className="gi-btn gi-cta"
              onClick={() => trackEvent('invite_open', { kind: code })}
              style={{
                minHeight: 52, borderRadius: 999, background: COLORS.primary, color: '#FFFFFF', fontSize: 15, fontWeight: 800,
                textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>이 초대장으로 모임 열기</Link>
            <button type="button" className="gi-btn gi-btn-ghost gi-share" onClick={share} style={{
              minHeight: 48, borderRadius: 999, border: '1.5px solid #DDDDDD', background: '#FFFFFF', color: COLORS.text,
              fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
            }}><span className="gi-long">친구에게 </span>링크 보내기</button>
          </div>
          <div className="gi-order-note" style={{ maxWidth: 420, marginTop: -8, fontSize: 12, lineHeight: 1.5, color: COLORS.textSecondary, textAlign: 'center', wordBreak: 'keep-all' }}>
            가입은 1분, 모집 알림과 전날 안내는 해피가 챙겨요.
          </div>
        </div>

        <div className="gi-order-poster" style={{ minWidth: 0 }}>
          <div key={bump} className="gi-poster" aria-live="polite" aria-label="초대장 미리 보기" style={{
            background: what.bg, color: '#FFFFFF', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 12,
            transform: 'rotate(-1.2deg)', boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 11, letterSpacing: 1.5, color: '#D6D6D6' }}>
              <span>HAPPINESS · 출사 초대장</span><span>{when.key.toUpperCase()} · {what.label}</span>
            </div>
            <div className="gi-poster-title" style={{ fontSize: 'clamp(26px, 3vw, 34px)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.22, whiteSpace: 'pre-line', wordBreak: 'keep-all' }}>{what.title}</div>
            <div aria-hidden="true" style={{ display: 'flex', gap: 4 }}>
              {what.swatches.map(c => <span key={c} className="gi-swatch" style={{ flex: 1, height: 22, borderRadius: 4, background: c, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)' }} />)}
            </div>
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: '52px 1fr', rowGap: 5, fontSize: 13, lineHeight: 1.45 }}>
              <dt style={{ color: '#BDBDBD' }}>언제</dt><dd style={{ margin: 0 }}>{whenText}</dd>
              <dt style={{ color: '#BDBDBD' }}>어디</dt><dd style={{ margin: 0 }}>{what.location}</dd>
              <dt style={{ color: '#BDBDBD' }}>챙길 것</dt><dd style={{ margin: 0 }}>{what.prep}</dd>
            </dl>
            <div className="gi-poster-foot" style={{ borderTop: '1px dashed #5A5A5A', paddingTop: 10, display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#D6D6D6' }}>
              <span>6명 · 초보 환영</span><span>해피가 쓴 초안</span>
            </div>
          </div>
        </div>
      </div>

      {recruiting.length > 0 && (
        <div style={{ marginTop: 28, paddingTop: 16, borderTop: `1px solid ${COLORS.border}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: COLORS.text }}>이미 모집 중인 출사</h2>
            <Link to="/gatherings" style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, textDecoration: 'none' }}>모두 보기 →</Link>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
            {recruiting.map(g => (
              <Link key={g.id} to={`/gatherings/${g.id}`} style={{
                border: `1px solid ${COLORS.border}`, borderRadius: 14, padding: '12px 14px', textDecoration: 'none', color: COLORS.text, minWidth: 0,
              }}>
                <div style={{ fontSize: 12, color: COLORS.textSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {fmtShort(g.startDateTime)}{g.location ? ` · ${g.location}` : ''}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.title}</div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

const DAY = ['일', '월', '화', '수', '목', '금', '토'];
function fmtShort(s?: string) {
  if (!s) return '';
  const d = new Date(s);
  if (isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}/${d.getDate()} (${DAY[d.getDay()]}) ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
