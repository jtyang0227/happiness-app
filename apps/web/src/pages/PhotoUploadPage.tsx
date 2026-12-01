import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../components/common/Button';
import { COLORS, GENRE_LIST } from '../constants/colors';
import { useAuth } from '../contexts/AuthContext';
import { apiCall } from '../api/typedApi';
import { seriesApi } from '../services/api';
import { shrinkForUpload } from '../services/uploadApi';
import { trackEvent } from '../utils/analytics';
import {
  MAX_FILES, SERVER_MAX_BYTES, ACCEPT_TYPES, titleFromFilename, screenFiles, runPool, uploadErrorMessage, readFlag, writeFlag,
} from '../utils/quickUpload';

/**
 * 쉬운 사진 등록 (/photo/new) — PLANNING_easy-photo-upload.md P0, 디자인 DESIGN_PROMPT_easy-photo-upload.md(시안 A).
 * 고르기 → 카드에서 확인(제목 자동, 장르·작업 묶기는 선택) → 사진마다 POST /photos/quick(동시에 2장) → 완료.
 * 보정은 카드의 "보정하기"로 기존 에디터를 덮어 연다.
 */
const QuickEditorOverlay = lazy(() => import('../components/upload/QuickEditorOverlay'));

type Status = 'ready' | 'uploading' | 'done' | 'error';
interface Item {
  key: string;
  file: File;
  preview: string;
  title: string;
  autoTitle: boolean;
  edited: boolean;
  status: Status;
  progress: number;
  error: string;
  photoId: number | null;
  thumb: string | null;
}

const GUIDE_KEY = 'upload_guide_seen';
const FIRST_DONE_KEY = 'upload_first_done';
const GENRE_KEY = 'upload_last_genre';

let seq = 0;
function makeItem(file: File): Item {
  const title = titleFromFilename(file.name);
  return {
    key: `u${Date.now()}_${seq++}`, file, preview: URL.createObjectURL(file),
    title, autoTitle: title !== '', edited: false, status: 'ready', progress: 0, error: '', photoId: null, thumb: null,
  };
}

const CSS = `
  .pu-drop:focus-visible, .pu-chip:focus-visible, .pu-link:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
  .pu-chip:active, .pu-drop:active { transform: scale(0.98); }
  .pu-link:hover { color: ${COLORS.text}; text-decoration: underline; }
  .pu-bar { position: sticky; bottom: 0; }
  @media (max-width: 767px) {
    .pu-bar { bottom: calc(60px + env(safe-area-inset-bottom)); }
  }
  @keyframes pu-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .pu-card { animation: none !important; } }
`;

export default function PhotoUploadPage() {
  const { user } = useAuth() as any;
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  itemsRef.current = items;
  const [notices, setNotices] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [genre, setGenre] = useState<string>(() => readFlag(GENRE_KEY) || '');
  const [groupOpen, setGroupOpen] = useState(false);
  const [group, setGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState<{ ids: number[]; thumbs: string[]; seriesId: number | null; seriesError: string } | null>(null);
  const [guide, setGuide] = useState(() => readFlag(GUIDE_KEY) !== '1');
  const [firstDone, setFirstDone] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [live, setLive] = useState('');

  // 미리보기 주소 정리
  useEffect(() => () => { itemsRef.current.forEach(i => URL.revokeObjectURL(i.preview)); }, []);

  // 올리지 않은 사진이 있으면 새로고침·닫기 확인
  const pending = items.some(i => i.status !== 'done');
  useEffect(() => {
    if (!pending || finished) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [pending, finished]);

  // itemsRef도 바로 고친다 — 올리기가 끝난 직후(다시 그리기 전) 결과를 판정하기 위해
  const patch = useCallback((key: string, p: Partial<Item>) => {
    itemsRef.current = itemsRef.current.map(i => (i.key === key ? { ...i, ...p } : i));
    setItems(prev => prev.map(i => (i.key === key ? { ...i, ...p } : i)));
  }, []);

  const addFiles = useCallback((list: FileList | File[] | null) => {
    if (!list || running) return;
    const { ok, rejected } = screenFiles(Array.from(list), itemsRef.current.length);
    setNotices(rejected);
    if (ok.length) {
      setFinished(null);
      setItems(prev => [...prev, ...ok.map(makeItem)]);
      setLive(`${ok.length}장을 골랐어요.`);
    }
  }, [running]);

  // 붙여넣기(Ctrl/⌘+V) — 입력란 안에서 글자를 붙여넣는 건 방해하지 않는다
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || []).filter(f => f.type.startsWith('image/'));
      if (files.length === 0) return;
      e.preventDefault();
      addFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  // 화면 어디에 놓아도 받는다
  useEffect(() => {
    let t: any;
    const over = (e: DragEvent) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); clearTimeout(t); setDragging(true); } };
    const leave = () => { clearTimeout(t); t = setTimeout(() => setDragging(false), 80); };
    const drop = (e: DragEvent) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); clearTimeout(t); };
  }, [addFiles]);

  const remove = (key: string) => {
    setItems(prev => {
      const it = prev.find(i => i.key === key);
      if (it) URL.revokeObjectURL(it.preview);
      return prev.filter(i => i.key !== key);
    });
  };

  const chooseGenre = (code: string) => {
    const next = genre === code ? '' : code;
    setGenre(next);
    writeFlag(GENRE_KEY, next);
  };

  const uploadOne = async (it: Item) => {
    patch(it.key, { status: 'uploading', progress: 0, error: '' });
    try {
      const file = await shrinkForUpload(it.file);
      if (file.size > SERVER_MAX_BYTES) throw { response: { data: { message: '줄여도 20MB가 넘어서 올릴 수 없어요.' } } };
      const fd = new FormData();
      fd.append('file', file, it.file.name);
      const meta: Record<string, string> = {};
      if (it.title.trim()) meta.title = it.title.trim();
      if (genre) meta.genre = genre;
      fd.append('meta', JSON.stringify(meta));
      const res = await apiCall('POST /photos/quick', {
        body: fd,
        config: {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 120000,
          onUploadProgress: (e) => { if (e.total) patch(it.key, { progress: Math.min(95, Math.round((e.loaded * 100) / e.total)) }); },
        },
      });
      const photo = res?.data;
      patch(it.key, { status: 'done', progress: 100, photoId: photo?.id ?? null, thumb: photo?.thumbnailUrl || photo?.imageUrl || null });
    } catch (err) {
      patch(it.key, { status: 'error', progress: 0, error: uploadErrorMessage(err) });
    }
  };

  const start = async (onlyFailed = false) => {
    const targets = itemsRef.current.filter(i => (onlyFailed ? i.status === 'error' : i.status === 'ready' || i.status === 'error'));
    if (targets.length === 0 || running) return;
    setRunning(true);
    setNotices([]);
    setLive(`${targets.length}장을 올리는 중이에요.`);
    trackEvent('upload_start', { count: targets.length });
    await runPool(targets, 2, uploadOne);
    setRunning(false);
    await finalize();
  };

  const retryOne = async (it: Item) => {
    if (running) return;
    setRunning(true);
    await uploadOne(it);
    setRunning(false);
    await finalize();
  };

  const finalize = async () => {
    const all = itemsRef.current;
    if (all.some(i => i.status === 'ready')) return;
    const failed = all.filter(i => i.status === 'error').length;
    if (failed > 0) {
      setLive(`${failed}장을 올리지 못했어요. 실패한 사진만 다시 시도할 수 있어요.`);
      return;
    }
    const ids = all.map(i => i.photoId).filter((v): v is number => v != null);
    trackEvent('upload_complete', { count: ids.length });
    trackEvent('photo_upload', { source: 'quick', count: ids.length });

    let seriesId: number | null = null;
    let seriesError = '';
    if (group && ids.length >= 2) {
      try {
        const s = await seriesApi.create({ title: groupTitle.trim() || `${ids.length}장 작업`, draft: true });
        seriesId = s?.id ?? null;
        if (seriesId) for (let i = 0; i < ids.length; i++) await seriesApi.addPhoto(seriesId, ids[i], i);
      } catch {
        seriesError = '사진은 올렸지만 작업으로 묶지 못했어요. 내 작업에서 다시 묶어 주세요.';
      }
    }
    const first = readFlag(FIRST_DONE_KEY) !== '1';
    writeFlag(FIRST_DONE_KEY, '1');
    setFirstDone(first);
    setFinished({ ids, thumbs: all.map(i => i.thumb || i.preview), seriesId, seriesError });
    setLive(`${ids.length}장을 올렸어요.`);
    window.scrollTo({ top: 0 });
  };

  const reset = () => {
    itemsRef.current.forEach(i => URL.revokeObjectURL(i.preview));
    setItems([]); setFinished(null); setGroup(false); setGroupOpen(false); setGroupTitle(''); setNotices([]);
  };

  const applyEdit = (key: string, f: File) => {
    setItems(prev => prev.map(i => {
      if (i.key !== key) return i;
      URL.revokeObjectURL(i.preview);
      return { ...i, file: f, preview: URL.createObjectURL(f), edited: true, status: i.status === 'done' ? 'done' : 'ready', error: '' };
    }));
    setEditing(null);
  };

  const editingItem = useMemo(() => items.find(i => i.key === editing) || null, [items, editing]);
  const remaining = items.filter(i => i.status !== 'done').length;
  const failedCount = items.filter(i => i.status === 'error').length;
  const doneCount = items.filter(i => i.status === 'done').length;

  const pageStyle: React.CSSProperties = { maxWidth: 720, margin: '0 auto', padding: '24px 16px 0', boxSizing: 'border-box' };

  /* ── 완료 ─────────────────────────────────────────── */
  if (finished) {
    const one = finished.ids.length === 1 ? finished.ids[0] : null;
    return (
      <div style={pageStyle}>
        <style>{CSS}</style>
        <div aria-live="polite" className="sr-only">{live}</div>
        <div style={{ textAlign: 'center', padding: '32px 0 20px' }}>
          <div aria-hidden style={{ width: 56, height: 56, borderRadius: '50%', background: COLORS.primary, color: '#fff', fontSize: 26, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>✓</div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: COLORS.text, margin: '16px 0 6px' }}>{finished.ids.length}장을 올렸어요</h1>
          <p style={{ fontSize: 14, color: COLORS.textSecondary, margin: 0 }}>
            {finished.seriesId ? '작업 초안으로 묶었어요. 내 작업에서 공개할 수 있어요.' : '이제 포트폴리오와 둘러보기에 보여요.'}
          </p>
          {finished.seriesError && <p role="alert" style={{ fontSize: 13, color: COLORS.danger, margin: '8px 0 0' }}>{finished.seriesError}</p>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, borderRadius: 12, overflow: 'hidden', marginBottom: 20 }}>
          {finished.thumbs.slice(0, 6).map((src, i) => (
            <img key={i} src={src} alt="" style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', display: 'block', background: COLORS.fill }} />
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Button size="lg" fullWidth onClick={() => navigate(one ? `/photo/${one}` : finished.seriesId ? '/series' : '/profile')}>
            {one ? '올린 사진 보기' : finished.seriesId ? '내 작업에서 보기' : '올린 사진 보기'}
          </Button>
          {user?.profileName && (
            <Button size="lg" variant="secondary" fullWidth onClick={() => navigate(`/portfolio/${user.profileName}`)}>포트폴리오에서 보기</Button>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {!finished.seriesId && finished.ids.length >= 2 && (
              <Button variant="ghost" style={{ flex: 1 }} onClick={() => navigate('/series')}>작업으로 묶기</Button>
            )}
            {one && <Button variant="ghost" style={{ flex: 1 }} onClick={() => navigate(`/photo/${one}?spot=1`)}>📍 스팟 붙이기</Button>}
            <Button variant="ghost" style={{ flex: 1 }} onClick={reset}>＋ 더 올리기</Button>
          </div>
        </div>
        {firstDone && (
          <div style={{ marginTop: 20, background: COLORS.fill, borderRadius: 12, padding: '14px 16px', fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.6 }}>
            <strong style={{ color: COLORS.text }}>다음엔 작업 노트를 써 보세요.</strong> 어떤 촬영이었는지 적어 두면 의뢰인이 문의하기 쉬워져요.{' '}
            <Link className="pu-link" to="/series" style={{ color: COLORS.text, fontWeight: 600 }}>내 작업 열기</Link>
          </div>
        )}
      </div>
    );
  }

  /* ── 고르기·준비·올리는 중 ─────────────────────────── */
  return (
    <div style={pageStyle}>
      <style>{CSS}</style>
      <div aria-live="polite" className="sr-only">{live}</div>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: COLORS.text, margin: '0 0 4px' }}>사진 올리기</h1>
      <p style={{ fontSize: 14, color: COLORS.textSecondary, margin: '0 0 16px' }}>고르고, 확인하고, 올리면 끝이에요. 보정은 원할 때만 하세요.</p>

      {guide && items.length === 0 && (
        <div style={{ background: COLORS.fill, borderRadius: 14, padding: '16px', marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text, marginBottom: 10 }}>처음이세요? 이렇게 올려요</div>
          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.8 }}>
            <li>사진을 고르세요 (여러 장도 한 번에)</li>
            <li>제목은 자동으로 채워져요. 바꾸고 싶을 때만 고치세요</li>
            <li>"올리기"를 누르면 끝. 장르·작업 묶기는 나중에 해도 돼요</li>
          </ol>
          <div style={{ marginTop: 12 }}>
            <Button size="sm" onClick={() => { setGuide(false); writeFlag(GUIDE_KEY, '1'); }}>알겠어요</Button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <>
          <button
            type="button"
            className="pu-drop"
            onClick={() => fileRef.current?.click()}
            style={{
              width: '100%', height: 220, borderRadius: 16, cursor: 'pointer',
              border: `2px ${dragging ? 'solid' : 'dashed'} ${dragging ? COLORS.primary : COLORS.border}`,
              background: dragging ? COLORS.fill : COLORS.surface,
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10,
              transition: 'border-color 0.15s, background 0.15s, transform 0.1s', fontFamily: 'inherit',
            }}
          >
            <span aria-hidden style={{ width: 52, height: 52, borderRadius: '50%', background: COLORS.primary, color: '#fff', fontSize: 28, lineHeight: '52px' }}>＋</span>
            <span style={{ fontSize: 16, fontWeight: 700, color: COLORS.text }}>사진 고르기</span>
            <span style={{ fontSize: 13, color: COLORS.textMuted }}>끌어 놓거나 붙여넣어도 돼요</span>
          </button>
          <p style={{ fontSize: 12, color: COLORS.textMuted, margin: '10px 0 0', textAlign: 'center' }}>
            JPG·PNG·WEBP·GIF, 한 장 50MB까지, 한 번에 {MAX_FILES}장
          </p>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
            <strong style={{ fontSize: 15, color: COLORS.text }}>
              {running ? `올리는 중 ${doneCount}/${items.length}` : `${items.length}장 골랐어요`}
            </strong>
            <Button size="sm" variant="secondary" disabled={running || items.length >= MAX_FILES} onClick={() => fileRef.current?.click()}>＋ 더 고르기</Button>
          </div>

          {/* 공통 정보 */}
          <section aria-label="공통 정보" style={{ border: `1px solid ${COLORS.border}`, borderRadius: 14, padding: '14px 14px 12px', marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 8 }}>
              장르 <span style={{ fontWeight: 400, color: COLORS.textMuted }}>· 선택 · 나중에 바꿔도 돼요</span>
            </div>
            <div role="group" aria-label="장르" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
              {GENRE_LIST.map(g => {
                const on = genre === g.code;
                return (
                  <button key={g.code} type="button" className="pu-chip" aria-pressed={on} disabled={running} onClick={() => chooseGenre(g.code)}
                    style={{
                      flexShrink: 0, height: 32, padding: '0 12px', borderRadius: 999, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer',
                      border: 'none', background: on ? COLORS.primary : COLORS.fill, color: on ? '#fff' : COLORS.textSecondary, fontWeight: on ? 600 : 500,
                    }}>{g.label}</button>
                );
              })}
            </div>

            {items.length >= 2 && (
              <div style={{ borderTop: `1px solid ${COLORS.borderLight}`, marginTop: 10, paddingTop: 10 }}>
                <button type="button" className="pu-link" aria-expanded={groupOpen} onClick={() => setGroupOpen(o => !o)}
                  style={{ background: 'none', border: 'none', padding: 0, fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, cursor: 'pointer', fontFamily: 'inherit' }}>
                  작업으로 묶기 {group ? '· 켜짐' : '· 선택'} {groupOpen ? '▴' : '▾'}
                </button>
                {groupOpen && (
                  <div style={{ marginTop: 8 }}>
                    <p style={{ fontSize: 12, color: COLORS.textMuted, margin: '0 0 8px', lineHeight: 1.5 }}>
                      여러 장을 한 작업(촬영 1건)으로 묶으면 포트폴리오에 함께 보여요. 초안으로 만들어지고, 내 작업에서 공개할 수 있어요.
                    </p>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: COLORS.text, cursor: 'pointer' }}>
                      <input type="checkbox" checked={group} disabled={running} onChange={e => setGroup(e.target.checked)} />
                      이 사진들을 한 작업으로 묶기
                    </label>
                    {group && (
                      <input
                        aria-label="작업 이름" value={groupTitle} maxLength={100} disabled={running}
                        onChange={e => setGroupTitle(e.target.value)} placeholder="작업 이름 (예: 봄 웨딩 스냅)"
                        style={{ marginTop: 8, width: '100%', boxSizing: 'border-box', height: 40, borderRadius: 10, border: `1px solid ${COLORS.border}`, padding: '0 12px', fontSize: 14, fontFamily: 'inherit', background: COLORS.surface }}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 사진 카드 */}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map((it, idx) => (
              <li key={it.key} className="pu-card" style={{
                display: 'flex', gap: 12, padding: 10, borderRadius: 14, border: `1px solid ${it.status === 'error' ? COLORS.danger : COLORS.border}`,
                background: COLORS.surface, animation: `pu-in 0.25s ease both`, animationDelay: `${Math.min(idx, 10) * 30}ms`,
              }}>
                <img src={it.preview} alt="" style={{ width: 72, height: 72, borderRadius: 10, objectFit: 'cover', flexShrink: 0, background: COLORS.fill }} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      aria-label={`${idx + 1}번째 사진 제목`} value={it.title} maxLength={100}
                      disabled={running || it.status === 'done'}
                      onChange={e => patch(it.key, { title: e.target.value, autoTitle: false })}
                      placeholder="자동 · 올린 날짜로 정해요"
                      style={{ flex: 1, minWidth: 0, height: 34, borderRadius: 8, border: 'none', background: COLORS.fill, padding: '0 10px', fontSize: 14, fontFamily: 'inherit', color: COLORS.text }}
                    />
                    {it.autoTitle && (
                      <span title="파일 이름으로 정했어요" style={{ flexShrink: 0, fontSize: 11, fontWeight: 600, color: COLORS.textSecondary, background: COLORS.primaryLight, borderRadius: 6, padding: '2px 6px' }}>자동</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, minHeight: 20 }}>
                    {it.status === 'uploading' ? (
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div role="progressbar" aria-label={`${idx + 1}번째 사진 올리는 중`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={it.progress}
                          style={{ flex: 1, height: 4, borderRadius: 2, background: COLORS.fill, overflow: 'hidden' }}>
                          <div style={{ width: `${it.progress}%`, height: '100%', background: COLORS.primary, transition: 'width 0.2s' }} />
                        </div>
                        <span style={{ fontSize: 12, color: COLORS.textMuted }}>{it.progress}%</span>
                      </div>
                    ) : it.status === 'done' ? (
                      <span style={{ color: COLORS.successText, fontWeight: 600 }}>✓ 올렸어요</span>
                    ) : (
                      <>
                        {it.file.type !== 'image/gif' && (
                          <button type="button" className="pu-link" disabled={running} onClick={() => setEditing(it.key)}
                            style={linkBtn}>{it.edited ? '다시 보정하기' : '보정하기'}</button>
                        )}
                        <button type="button" className="pu-link" disabled={running} onClick={() => remove(it.key)} style={linkBtn}>빼기</button>
                        {it.edited && <span style={{ fontSize: 12, color: COLORS.textMuted }}>보정함</span>}
                      </>
                    )}
                  </div>
                  {it.status === 'error' && (
                    <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: COLORS.danger }}>
                      <span style={{ flex: 1, minWidth: 0 }}>{it.error}</span>
                      <Button size="sm" variant="secondary" disabled={running} onClick={() => retryOne(it)}>다시 시도</Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {notices.length > 0 && (
        <div role="alert" style={{ marginTop: 12, background: COLORS.dangerTonal, color: COLORS.dangerDark, borderRadius: 10, padding: '10px 12px', fontSize: 13, lineHeight: 1.6 }}>
          {notices.map((n, i) => <div key={i}>{n}</div>)}
        </div>
      )}

      <input ref={fileRef} type="file" multiple hidden accept={[...ACCEPT_TYPES, '.heic', '.heif'].join(',')}
        onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />

      {items.length > 0 && (
        <div className="pu-bar" style={{ marginTop: 16, background: COLORS.surface, borderTop: `1px solid ${COLORS.border}`, padding: '12px 0', zIndex: 5 }}>
          {failedCount > 0 && !running ? (
            <Button size="lg" fullWidth onClick={() => start(true)}>실패한 {failedCount}장 다시 올리기</Button>
          ) : (
            <Button size="lg" fullWidth loading={running} disabled={remaining === 0} onClick={() => start(false)}>
              {running ? `올리는 중 ${doneCount}/${items.length}` : `${remaining}장 올리기`}
            </Button>
          )}
          {running && <p style={{ fontSize: 12, color: COLORS.textMuted, textAlign: 'center', margin: '8px 0 0' }}>다 올라갈 때까지 이 화면을 닫지 마세요.</p>}
        </div>
      )}

      {editingItem && (
        <Suspense fallback={null}>
          <QuickEditorOverlay file={editingItem.file} onApply={f => applyEdit(editingItem.key, f)} onCancel={() => setEditing(null)} />
        </Suspense>
      )}
    </div>
  );
}

const linkBtn: React.CSSProperties = {
  background: 'none', border: 'none', padding: 0, fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, cursor: 'pointer', fontFamily: 'inherit',
};
