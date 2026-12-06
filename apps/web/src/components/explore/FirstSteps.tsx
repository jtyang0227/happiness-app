import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import { authApi } from '../../services/api';
import { useUpload } from '../../contexts/UploadContext';
import { firstStepsState, firstStepsKeys } from '../../utils/firstSteps';

/**
 * 첫 3걸음 카드 (DESIGN_PROMPT_first-steps.md, 시안 A) — 가입한 회원이 둘러보기 맨 위에서 보는 할 일 3개.
 * ① 사진 한 장 올리기 ② 프로필 사진·한 줄 소개 ③ 내 페이지 주소 보내기.
 * 이미 사진·프로필이 있는 회원(처음 온 사람이 아님)에게는 처음부터 보이지 않고, 한 번 보인 회원은
 * 다 하거나 "나중에 할게요"를 누를 때까지 보인다. 상태는 이 기기의 localStorage(회원별)에만.
 */
function read(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, v: string) { try { localStorage.setItem(key, v); } catch { /* 저장 못 해도 화면은 동작 */ } }

export default function FirstSteps({ user, onVisibleChange }: { user: any; onVisibleChange?: (visible: boolean) => void }) {
  const { pickPhotos, items } = useUpload();
  const keys = firstStepsKeys(user.id);
  const [photoCount, setPhotoCount] = useState<number | null>(null);
  const [hidden, setHidden] = useState(() => read(keys.hidden) === '1');
  const [shared, setShared] = useState(() => read(keys.shared) === '1');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (hidden) return;
    let alive = true;
    authApi.getStats(user.id)
      .then(res => { if (alive) setPhotoCount(Number((res?.data ?? res)?.photoCount) || 0); })
      .catch(() => { if (alive) setPhotoCount(0); });
    return () => { alive = false; };
  }, [user.id, hidden]);

  const uploadedNow = items.some(i => i.status === 'done');
  const state = firstStepsState({
    photoCount: uploadedNow ? Math.max(1, photoCount ?? 0) : photoCount,
    hasProfile: !!(user.avatarUrl || (user.bio && String(user.bio).trim())),
    shared,
    seen: read(keys.seen) === '1',
    hidden,
  });

  useEffect(() => { if (state.visible) write(keys.seen, '1'); }, [state.visible, keys.seen]);
  useEffect(() => { onVisibleChange?.(state.visible); }, [state.visible, onVisibleChange]);

  if (!state.visible) return null;

  const pageUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://happiness.io.kr'}/portfolio/${user.profileName || ''}`;
  const hide = () => { write(keys.hidden, '1'); setHidden(true); };
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: `${user.name || ''}의 사진 페이지`, url: pageUrl });
      else { await navigator.clipboard.writeText(pageUrl); setCopied(true); }
    } catch (e) {
      if ((e as any)?.name === 'AbortError') return; // 공유 창을 닫으면 완료로 치지 않는다
      try { await navigator.clipboard.writeText(pageUrl); setCopied(true); } catch { return; }
    }
    write(keys.shared, '1');
    setShared(true);
  };

  const steps = [
    { done: state.steps.photo, title: '사진 한 장 올리기', sub: '고르면 끝, 제목은 자동', action: pickPhotos, label: '사진 고르기' },
    { done: state.steps.profile, title: '프로필 사진·한 줄 소개', sub: '찾아온 사람이 나를 알아보게', to: '/profile?tab=settings', label: '프로필 꾸미기' },
    { done: state.steps.share, title: '내 페이지 주소 보내기', sub: copied ? '주소를 복사했어요' : `happiness.io.kr/portfolio/${user.profileName || ''}`, action: share, label: '주소 보내기' },
  ];
  const nextIdx = steps.findIndex(s => !s.done);
  const doneCount = steps.filter(s => s.done).length;

  return (
    <section aria-labelledby="first-steps-title" style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 16px 8px' }}>
      <style>{`
        .fs-step { transition: background .15s ease, transform .12s ease-out; }
        .fs-step:active { transform: scale(0.98); }
        .fs-step:focus-visible, .fs-link:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { .fs-step { transition: none; } }
      `}</style>
      <div style={{ maxWidth: 560 }}>
        <div style={{ fontSize: 13, color: COLORS.textMuted }}>{user.name ? `${user.name}님, 반가워요` : '반가워요'}</div>
        <h2 id="first-steps-title" style={{ margin: '6px 0 0', fontSize: 'clamp(22px, 3.4vw, 28px)', fontWeight: 800, lineHeight: 1.35, letterSpacing: '-0.5px', color: COLORS.text }}>
          {state.allDone ? <>내 사진 페이지가<br />준비됐어요</> : <>세 걸음이면<br />내 사진 페이지가 생겨요</>}
        </h2>
        <div role="progressbar" aria-label="첫 3걸음 진행" aria-valuemin={0} aria-valuemax={3} aria-valuenow={doneCount}
          style={{ marginTop: 14, height: 6, borderRadius: 3, background: COLORS.fill }}>
          <div style={{ width: `${(doneCount / 3) * 100}%`, height: 6, borderRadius: 3, background: COLORS.primary, transition: 'width .3s ease' }} />
        </div>

        <ol style={{ listStyle: 'none', margin: '14px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {steps.map((s, i) => {
            const isNext = i === nextIdx;
            const inner = (
              <>
                <span aria-hidden="true" style={{
                  width: 30, height: 30, borderRadius: 15, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 14, fontWeight: 800,
                  background: s.done ? COLORS.text : isNext ? '#FFFFFF' : 'transparent',
                  color: s.done ? '#FFFFFF' : COLORS.text,
                  border: s.done || isNext ? 'none' : `1.5px solid ${COLORS.text}`,
                }}>{s.done ? '✓' : i + 1}</span>
                <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 700, textDecoration: s.done ? 'line-through' : 'none' }}>{s.title}</span>
                  <span style={{ display: 'block', fontSize: 12, marginTop: 2, color: isNext ? '#CCCCCC' : COLORS.textSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.done ? '했어요' : s.sub}
                  </span>
                </span>
                {!s.done && <span aria-hidden="true" style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>{isNext ? `${s.label} →` : '→'}</span>}
              </>
            );
            const style: React.CSSProperties = {
              display: 'flex', alignItems: 'center', gap: 14, width: '100%', boxSizing: 'border-box', minHeight: 64,
              padding: '14px 16px', borderRadius: 16, border: 'none', cursor: s.done ? 'default' : 'pointer',
              background: isNext ? COLORS.primary : COLORS.fill, color: isNext ? '#FFFFFF' : COLORS.text,
              opacity: s.done ? 0.6 : 1, textDecoration: 'none', fontFamily: 'inherit',
            };
            return (
              <li key={s.title}>
                {s.done ? <div style={style}>{inner}</div>
                  : s.to ? <Link to={s.to} className="fs-step" style={style}>{inner}</Link>
                  : <button type="button" onClick={s.action} className="fs-step" style={style}>{inner}</button>}
              </li>
            );
          })}
        </ol>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 8 }}>
          {user.profileName
            ? <Link to={`/portfolio/${user.profileName}`} className="fs-link" style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, textDecoration: 'none', padding: '10px 0' }}>내 페이지 미리 보기 →</Link>
            : <span />}
          <button type="button" onClick={hide} className="fs-link" style={{
            minHeight: 40, padding: '0 4px', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit',
            fontSize: 13, color: COLORS.textMuted,
          }}>{state.allDone ? '닫기' : '나중에 할게요'}</button>
        </div>

        <div style={{ marginTop: 18, fontSize: 15, fontWeight: 800, color: COLORS.text }}>이런 것도 할 수 있어요</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 10 }}>
          <Link to="/gatherings" className="fs-link" style={{ padding: 14, borderRadius: 14, border: `1px solid ${COLORS.border}`, textDecoration: 'none', color: COLORS.text }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>출사 같이 가기</span>
            <span style={{ display: 'block', fontSize: 12, color: COLORS.textSecondary, marginTop: 3 }}>모임에서 함께 찍어요</span>
          </Link>
          <Link to="/workspace" className="fs-link" style={{ padding: 14, borderRadius: 14, border: `1px solid ${COLORS.border}`, textDecoration: 'none', color: COLORS.text }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>촬영 문의 받기</span>
            <span style={{ display: 'block', fontSize: 12, color: COLORS.textSecondary, marginTop: 3 }}>문의·예약이 업무에 모여요</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
