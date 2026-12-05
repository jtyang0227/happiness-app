import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import { useUpload } from '../../contexts/UploadContext';
import { MoodSwatch } from '../photo/MoodTag';
import { moodCounts, uploadGyeolLine } from '../../utils/gyeolRead';
import { MOOD_COLORS } from '../../constants/colors';

/**
 * 사진 올리기 v2 — 화면 아래 진행·완료 알림 + 처음 한 번 안내 시트 (DESIGN_PROMPT_quick-upload-v2.md).
 * 어두운 카드(검정) 위 흰 글자·흰 버튼 — Cosmos 모노크롬의 다크 강조(darkAccent) 규칙.
 */

const CSS = `
  .ut-wrap { position: fixed; z-index: 260; left: 12px; right: 12px; bottom: calc(84px + env(safe-area-inset-bottom)); }
  @media (min-width: 768px) { .ut-wrap { left: auto; right: 24px; bottom: 24px; width: 380px; } }
  .ut-card { animation: ut-in 0.22s ease-out both; }
  @keyframes ut-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  .ut-btn { transition: opacity 0.15s, transform 0.1s; -webkit-tap-highlight-color: transparent; }
  .ut-btn:hover { opacity: 0.88; }
  .ut-btn:active { transform: scale(0.97); }
  .ut-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  .ut-sheet-btn:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
  .ut-backdrop { animation: ut-fade 0.18s ease-out both; }
  .ut-sheet { animation: ut-up 0.24s ease-out both; }
  @keyframes ut-fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes ut-up { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .ut-card, .ut-sheet, .ut-backdrop { animation: none !important; } }
`;

const ON_DARK = '#FFFFFF';
const ON_DARK_2 = 'rgba(255,255,255,0.72)';

function DarkButton({ children, onClick, primary, label, submit }: { children: React.ReactNode; onClick?: () => void; primary?: boolean; label?: string; submit?: boolean }) {
  return (
    <button
      type={submit ? 'submit' : 'button'} className="ut-btn" onClick={onClick} aria-label={label}
      style={{
        height: 36, padding: '0 14px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
        fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap',
        background: primary ? COLORS.darkAccent : 'transparent',
        color: primary ? COLORS.darkOnAccent : ON_DARK,
        border: primary ? 'none' : '1px solid rgba(255,255,255,0.32)',
      }}
    >{children}</button>
  );
}

export default function UploadTray() {
  const u = useUpload();
  const navigate = useNavigate();
  const [grouping, setGrouping] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [undoBusy, setUndoBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);
  const sheetBtnRef = useRef<HTMLButtonElement>(null);

  // 새 묶음이 시작되면 알림 안의 임시 상태 초기화
  const batchKey = u.items[0]?.key;
  useEffect(() => { setGrouping(false); setGroupTitle(''); setConfirmUndo(false); setEditing(false); setConfirmKey(null); setRemoveError(''); }, [batchKey]);
  useEffect(() => { if (grouping) titleRef.current?.focus(); }, [grouping]);
  useEffect(() => { if (u.introOpen) sheetBtnRef.current?.focus(); }, [u.introOpen]);
  useEffect(() => {
    if (!u.introOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') u.closeIntro(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [u.introOpen, u.closeIntro]);

  const total = u.items.filter(i => i.status !== 'removed').length;
  const done = u.items.filter(i => i.status === 'done');
  const failed = u.items.filter(i => i.status === 'error');
  const progress = total === 0 ? 0
    : Math.round(u.items.filter(i => i.status !== 'removed').reduce((s, i) => s + (i.status === 'done' ? 100 : i.status === 'error' ? 100 : i.progress), 0) / total);

  const showTray = u.items.length > 0 || u.notices.length > 0;

  const go = (to: string) => { u.dismiss(); navigate(to); };
  const view = () => (done.length === 1 && done[0].photoId ? go(`/photo/${done[0].photoId}`) : go('/profile'));

  const submitGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupBusy) return;
    setGroupBusy(true);
    await u.groupIntoWork(groupTitle);
    setGroupBusy(false);
    setGrouping(false);
  };
  // 사진 하나 빼기 — 이미 올라간 사진은 서버에서 지우므로 두 번 눌러야 지운다
  const removeThumb = async (key: string, uploaded: boolean) => {
    setRemoveError('');
    if (uploaded && confirmKey !== key) { setConfirmKey(key); return; }
    setConfirmKey(null);
    const ok = await u.removeOne(key);
    if (!ok) setRemoveError('빼지 못했어요. 사진 상세에서 지울 수 있어요.');
  };
  const doUndo = async () => {
    if (!confirmUndo) { setConfirmUndo(true); return; }
    setUndoBusy(true);
    await u.undoAll();
    setUndoBusy(false);
    setConfirmUndo(false);
  };

  let headline = '';
  let sub = '';
  if (!u.finished) {
    headline = `사진 올리는 중 · ${done.length}/${total}`;
    sub = '다른 화면으로 가도 계속 올라가요.';
  } else if (u.undone != null) {
    headline = u.undone > 0 ? `${u.undone}장을 지웠어요` : '지우지 못했어요';
    sub = u.undone > 0 ? '방금 올린 사진을 되돌렸어요.' : '사진을 눌러 하나씩 지울 수 있어요.';
  } else if (failed.length > 0) {
    headline = done.length > 0 ? `${done.length}장 올림 · ${failed.length}장 실패` : `${failed.length}장을 올리지 못했어요`;
    sub = failed[0]?.error || '';
  } else if (u.group?.seriesId) {
    headline = '작업 초안으로 묶었어요';
    sub = '내 작업에서 이름·이야기를 쓰고 공개할 수 있어요.';
  } else {
    headline = `${done.length}장을 올렸어요`;
    sub = u.firstBatch
      ? '포트폴리오와 둘러보기에 바로 보여요. 사진을 누르면 제목·장르를 언제든 바꿀 수 있어요.'
      : '포트폴리오에 바로 보여요.';
  }

  // 결 P1 F1 — 다 올라가면 서버가 읽은 결을 한 줄로(1장은 결 바꾸기로 사진 상세에)
  const success = u.finished && u.undone == null && failed.length === 0 && !u.group?.seriesId && done.length > 0;
  const gyeolLine = success ? uploadGyeolLine(done.map(i => i.colorMood)) : null;
  const gyeolTop = gyeolLine ? (MOOD_COLORS as any)[moodCounts(done.map(i => i.colorMood))[0]?.mood] : null;

  const thumbs = u.items.filter(i => i.status !== 'removed').slice(0, 4);

  return (
    <>
      <style>{CSS}</style>
      <div aria-live="polite" className="sr-only">{showTray ? headline : ''}</div>

      {showTray && (
        <div className="ut-wrap">
          <div className="ut-card" role="status" style={{
            background: COLORS.primary, color: ON_DARK, borderRadius: 18, padding: '14px 14px 12px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.22)', display: 'flex', flexDirection: 'column', gap: 10,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {thumbs.length > 0 && (
                <div aria-hidden style={{ display: 'flex', flexShrink: 0 }}>
                  {thumbs.map((t, i) => (
                    <img key={t.key} src={t.preview} alt="" style={{
                      width: 34, height: 34, objectFit: 'cover', borderRadius: 8, marginLeft: i === 0 ? 0 : -14,
                      border: `2px solid ${COLORS.primary}`, background: '#333', opacity: t.status === 'error' ? 0.45 : 1,
                    }} />
                  ))}
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.35 }}>{headline || '사진'}</div>
                {sub && <div style={{ fontSize: 12.5, color: ON_DARK_2, lineHeight: 1.5, marginTop: 2 }}>{sub}</div>}
              </div>
              {u.finished && (
                <button type="button" className="ut-btn" onClick={u.dismiss} aria-label="알림 닫기" style={{
                  width: 36, height: 36, borderRadius: '50%', border: 'none', background: 'transparent', color: ON_DARK,
                  fontSize: 18, cursor: 'pointer', flexShrink: 0,
                }}>✕</button>
              )}
            </div>

            {gyeolLine && gyeolTop && !grouping && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: ON_DARK }}>
                <MoodSwatch color={gyeolTop.dot} size={10} tone="dark" />
                <span style={{ flex: 1, minWidth: 0 }}>{gyeolLine}</span>
                {done.length === 1 && done[0].photoId && (
                  <button type="button" className="ut-btn" onClick={() => go(`/photo/${done[0].photoId}`)} style={{
                    minHeight: 32, padding: '0 10px', borderRadius: 999, border: 'none', cursor: 'pointer',
                    background: 'rgba(255,255,255,0.14)', color: ON_DARK, fontSize: 12, fontWeight: 700,
                  }}>결 바꾸기</button>
                )}
              </div>
            )}
            {!u.finished && total > 0 && (
              <div style={{ display: 'flex' }}>
                <DarkButton onClick={() => { setEditing(v => !v); setConfirmKey(null); }}>{editing ? '빼기 닫기' : '하나씩 빼기'}</DarkButton>
              </div>
            )}

            {!u.finished && (
              <div aria-hidden style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
                <div style={{ width: `${Math.max(4, progress)}%`, height: 4, background: ON_DARK, transition: 'width 0.2s ease-out' }} />
              </div>
            )}

            {editing && (
              <div role="group" aria-label="올린 사진 하나씩 빼기" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 168, overflowY: 'auto' }}>
                {u.items.filter(i => i.status !== 'removed').map((t, idx) => {
                  const uploaded = t.status === 'done';
                  const asking = confirmKey === t.key;
                  return (
                    <div key={t.key} style={{ position: 'relative', width: 56, height: 56, flexShrink: 0 }}>
                      <img src={t.preview} alt="" style={{
                        width: 56, height: 56, objectFit: 'cover', borderRadius: 10, background: '#333', display: 'block',
                        opacity: t.status === 'uploading' || t.status === 'waiting' ? 0.55 : t.status === 'error' ? 0.45 : 1,
                      }} />
                      {t.status === 'uploading' ? (
                        <span style={{ position: 'absolute', left: 0, right: 0, bottom: 4, textAlign: 'center', fontSize: 10, color: ON_DARK }}>올리는 중</span>
                      ) : (
                        <button
                          type="button" className="ut-btn" onClick={() => removeThumb(t.key, uploaded)}
                          aria-label={asking ? `${idx + 1}번째 사진 지우기 확인` : `${idx + 1}번째 사진 빼기`}
                          style={asking ? {
                            position: 'absolute', inset: 0, borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                            background: 'rgba(0,0,0,0.72)', color: ON_DARK, fontSize: 12, fontWeight: 700,
                          } : {
                            position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: '50%', cursor: 'pointer',
                            border: `2px solid ${COLORS.primary}`, background: ON_DARK, color: COLORS.primary, fontSize: 12, fontWeight: 700,
                            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0, lineHeight: 1,
                          }}
                        >{asking ? '지우기' : '✕'}</button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {removeError && <div role="alert" style={{ fontSize: 12, color: ON_DARK_2 }}>{removeError}</div>}

            {u.notices.length > 0 && (
              <div role="alert" style={{ fontSize: 12, color: ON_DARK_2, lineHeight: 1.5 }}>
                {u.notices.map(n => <div key={n}>· {n}</div>)}
              </div>
            )}
            {u.group?.error && <div role="alert" style={{ fontSize: 12, color: ON_DARK_2 }}>{u.group.error}</div>}

            {u.finished && grouping && (
              <form onSubmit={submitGroup} style={{ display: 'flex', gap: 8 }}>
                <label htmlFor="ut-group-title" className="sr-only">작업 이름</label>
                <input
                  id="ut-group-title" ref={titleRef} value={groupTitle} maxLength={100}
                  onChange={e => setGroupTitle(e.target.value)} placeholder="어떤 촬영이었나요? 예: 제주 스냅"
                  style={{
                    flex: 1, minWidth: 0, height: 36, borderRadius: 10, border: '1px solid rgba(255,255,255,0.32)',
                    background: 'rgba(255,255,255,0.08)', color: ON_DARK, padding: '0 10px', fontSize: 14, fontFamily: 'inherit',
                  }}
                />
                <DarkButton primary submit>{groupBusy ? '묶는 중' : '묶기'}</DarkButton>
                <DarkButton onClick={() => setGrouping(false)}>취소</DarkButton>
              </form>
            )}

            {u.finished && !grouping && u.undone == null && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {failed.length > 0 && <DarkButton primary onClick={u.retryFailed}>실패한 {failed.length}장 다시</DarkButton>}
                {done.length > 0 && failed.length === 0 && (
                  u.group?.seriesId
                    ? <DarkButton primary onClick={() => go('/series')}>내 작업 보기</DarkButton>
                    : <DarkButton primary onClick={view}>올린 사진 보기</DarkButton>
                )}
                {done.length >= 2 && !u.group?.seriesId && (
                  <DarkButton onClick={() => { setEditing(v => !v); setConfirmKey(null); }}>{editing ? '빼기 닫기' : '하나씩 빼기'}</DarkButton>
                )}
                {done.length >= 2 && !u.group?.seriesId && <DarkButton onClick={() => setGrouping(true)}>작업으로 묶기</DarkButton>}
                {done.length > 0 && !u.group?.seriesId && (
                  <DarkButton onClick={doUndo} label={confirmUndo ? `올린 ${done.length}장 지우기` : '되돌리기'}>
                    {undoBusy ? '지우는 중' : confirmUndo ? `${done.length}장 지우기` : '되돌리기'}
                  </DarkButton>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {u.introOpen && (
        <div
          className="ut-backdrop" onClick={u.closeIntro}
          style={{ position: 'fixed', inset: 0, zIndex: 1100 /* 챗봇 버튼(1000) 위 */, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <div
            className="ut-sheet" role="dialog" aria-modal="true" aria-labelledby="ut-intro-title"
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: 440, background: COLORS.surface, borderRadius: '22px 22px 0 0',
              padding: '24px 20px calc(20px + env(safe-area-inset-bottom))', boxSizing: 'border-box',
            }}
          >
            <h2 id="ut-intro-title" style={{ margin: 0, fontSize: 20, fontWeight: 700, color: COLORS.text }}>사진을 고르면 바로 올라가요</h2>
            <p style={{ margin: '6px 0 18px', fontSize: 14, color: COLORS.textSecondary, lineHeight: 1.6 }}>
              입력할 칸은 없어요. 여러 장도 한 번에 고를 수 있어요.
            </p>
            <ol style={{ listStyle: 'none', margin: '0 0 20px', padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                ['1', '사진첩에서 고르기', '최대 30장, JPG·PNG·WEBP'],
                ['2', '알아서 정리돼요', '제목·비율·색은 자동, 장르는 나중에 바꿔도 돼요'],
                ['3', '실수했다면 되돌리기', '올린 직후 아래 알림에서 한 번에 지울 수 있어요'],
              ].map(([n, t, d]) => (
                <li key={n} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <span aria-hidden style={{
                    width: 28, height: 28, borderRadius: '50%', background: COLORS.fill, color: COLORS.text, flexShrink: 0,
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700,
                  }}>{n}</span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <strong style={{ fontSize: 15, color: COLORS.text }}>{t}</strong>
                    <span style={{ fontSize: 13, color: COLORS.textSecondary }}>{d}</span>
                  </span>
                </li>
              ))}
            </ol>
            <button
              ref={sheetBtnRef} type="button" className="ut-sheet-btn" onClick={u.confirmIntro}
              style={{
                width: '100%', height: 52, borderRadius: 999, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                background: COLORS.primary, color: COLORS.surface, fontSize: 16, fontWeight: 700,
              }}
            >사진 고르기</button>
            <button
              type="button" className="ut-sheet-btn" onClick={u.closeIntro}
              style={{
                width: '100%', height: 44, marginTop: 6, border: 'none', background: 'transparent', cursor: 'pointer',
                color: COLORS.textSecondary, fontSize: 14, fontFamily: 'inherit',
              }}
            >나중에</button>
          </div>
        </div>
      )}
    </>
  );
}
