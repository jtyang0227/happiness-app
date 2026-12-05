import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { apiCall } from '../api/typedApi';
import { photoApi, seriesApi } from '../services/api';
import { shrinkForUpload } from '../services/uploadApi';
import { trackEvent } from '../utils/analytics';
import {
  SERVER_MAX_BYTES, ACCEPT_TYPES, titleFromFilename, exifDateOf, screenFiles, runPool, uploadErrorMessage, readFlag, writeFlag,
} from '../utils/quickUpload';

/**
 * 사진 올리기 v2 "고르면 끝" (PLANNING_easy-photo-upload-v2.md, 시안 A).
 * ＋ 를 누르면 화면 이동 없이 사진첩이 열리고, 고른 사진은 바로 POST /photos/quick 으로 올라간다(동시 2장).
 * 진행·완료·실패·작업으로 묶기·되돌리기는 화면 아래 알림(UploadTray)이 맡는다. 다른 화면으로 옮겨도 계속 올라간다.
 * 처음 한 번은 "고르면 바로 올라가요" 안내 시트를 먼저 보여 준다(처음 쓰는 사람용).
 */

export type UploadStatus = 'waiting' | 'uploading' | 'done' | 'error' | 'removed';
export interface UploadItem {
  key: string;
  file: File;
  preview: string;
  status: UploadStatus;
  progress: number;
  error: string;
  photoId: number | null;
  /** 서버가 읽은 결(colorMood) — 완료 알림 한 줄(결 P1 F1) */
  colorMood?: string | null;
}
export interface GroupResult { seriesId: number | null; error: string }

interface UploadCtx {
  items: UploadItem[];
  notices: string[];
  running: boolean;
  /** 이번 묶음이 다 끝났는지(대기·올리는 중 없음) */
  finished: boolean;
  introOpen: boolean;
  /** 처음 한 번만 true — 완료 알림에 도움말 한 줄 */
  firstBatch: boolean;
  group: GroupResult | null;
  undone: number | null;
  pickPhotos: () => void;
  confirmIntro: () => void;
  closeIntro: () => void;
  addFiles: (files: FileList | File[] | null) => void;
  retryFailed: () => void;
  groupIntoWork: (title: string) => Promise<void>;
  undoAll: () => Promise<void>;
  /** 사진 하나 빼기 — 대기·실패는 목록에서만, 올라간 사진은 서버에서 지운다. 올리는 중이면 false */
  removeOne: (key: string) => Promise<boolean>;
  dismiss: () => void;
}

const Ctx = createContext<UploadCtx | null>(null);
export const useUpload = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useUpload는 UploadProvider 안에서만 쓸 수 있어요');
  return v;
};

const INTRO_KEY = 'upload_intro_seen_v2';
const FIRST_DONE_KEY = 'upload_first_done';
let seq = 0;

/** 전역 끌어 놓기를 받지 않는 화면 — 자체 업로드 영역이 있는 곳 */
const OWN_DROP = [/^\/editor/, /^\/photo\/\d+\/edit/, /^\/login/, /^\/signup/];

export function UploadProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth() as any;
  const { pathname } = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const itemsRef = useRef<UploadItem[]>([]);
  itemsRef.current = items;
  const [notices, setNotices] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [firstBatch, setFirstBatch] = useState(false);
  const [group, setGroup] = useState<GroupResult | null>(null);
  const [undone, setUndone] = useState<number | null>(null);

  const patch = useCallback((key: string, p: Partial<UploadItem>) => {
    itemsRef.current = itemsRef.current.map(i => (i.key === key ? { ...i, ...p } : i));
    setItems(itemsRef.current);
  }, []);

  const clearBatch = useCallback(() => {
    itemsRef.current.forEach(i => URL.revokeObjectURL(i.preview));
    itemsRef.current = [];
    setItems([]);
    setNotices([]);
    setGroup(null);
    setUndone(null);
  }, []);

  const uploadOne = useCallback(async (it: UploadItem) => {
    // 기다리는 동안 알림에서 뺀 사진은 건너뛴다
    if (itemsRef.current.find(i => i.key === it.key)?.status !== 'waiting') return;
    patch(it.key, { status: 'uploading', progress: 0, error: '' });
    try {
      const file = await shrinkForUpload(it.file);
      if (file.size > SERVER_MAX_BYTES) throw { response: { data: { message: '줄여도 20MB가 넘어서 올릴 수 없어요.' } } };
      const fd = new FormData();
      fd.append('file', file, it.file.name);
      const meta: Record<string, string> = {};
      // 뜻 있는 파일 이름 > 찍은 날짜(EXIF) > 서버 기본값(올린 날짜)
      const shotOn = await exifDateOf(it.file);
      const title = titleFromFilename(it.file.name) || (shotOn ? `${shotOn} 사진` : '');
      if (title) meta.title = title;
      fd.append('meta', JSON.stringify(meta));
      const res = await apiCall('POST /photos/quick', {
        body: fd,
        config: {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 120000,
          onUploadProgress: (e) => { if (e.total) patch(it.key, { progress: Math.min(95, Math.round((e.loaded * 100) / e.total)) }); },
        },
      });
      patch(it.key, { status: 'done', progress: 100, photoId: res?.data?.id ?? null, colorMood: res?.data?.colorMood ?? null });
    } catch (err) {
      patch(it.key, { status: 'error', progress: 0, error: uploadErrorMessage(err) });
    }
  }, [patch]);

  // 대기 중인 사진이 남아 있으면 계속 돈다 — 올리는 도중에 더 고른 사진도 같은 묶음으로
  const drain = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    let started = 0;
    for (;;) {
      const targets = itemsRef.current.filter(i => i.status === 'waiting');
      if (targets.length === 0) break;
      started += targets.length;
      await runPool(targets, 2, uploadOne);
    }
    runningRef.current = false;
    setRunning(false);
    if (!itemsRef.current.some(i => i.status !== 'removed')) { clearBatch(); return; }
    const all = itemsRef.current;
    const ok = all.filter(i => i.status === 'done').length;
    if (started > 0 && ok > 0 && !all.some(i => i.status === 'error')) {
      trackEvent('upload_complete', { count: ok });
      trackEvent('photo_upload', { source: 'quick_v2', count: ok });
      if (readFlag(FIRST_DONE_KEY) !== '1') { setFirstBatch(true); writeFlag(FIRST_DONE_KEY, '1'); }
    }
  }, [uploadOne, clearBatch]);

  const addFiles = useCallback((list: FileList | File[] | null) => {
    if (!list || !user?.id) return;
    const current = itemsRef.current;
    // 지난 묶음이 다 끝났으면 새 묶음으로 시작
    const batchOver = current.length > 0 && !current.some(i => i.status === 'waiting' || i.status === 'uploading');
    if (batchOver) clearBatch();
    const base = batchOver ? 0 : itemsRef.current.length;
    const { ok, rejected } = screenFiles(Array.from(list), base);
    setNotices(rejected);
    if (ok.length === 0) return;
    setFirstBatch(false);
    const added: UploadItem[] = ok.map(file => ({
      key: `q${Date.now()}_${seq++}`, file, preview: URL.createObjectURL(file),
      status: 'waiting', progress: 0, error: '', photoId: null,
    }));
    itemsRef.current = [...itemsRef.current, ...added];
    setItems(itemsRef.current);
    trackEvent('upload_start', { count: added.length });
    void drain();
  }, [user?.id, clearBatch, drain]);

  const openPicker = useCallback(() => { inputRef.current?.click(); }, []);

  const pickPhotos = useCallback(() => {
    if (readFlag(INTRO_KEY) !== '1') { setIntroOpen(true); return; }
    openPicker();
  }, [openPicker]);

  // 안내 시트의 [사진 고르기] — 같은 누름 안에서 사진첩을 연다(브라우저가 막지 않게)
  const confirmIntro = useCallback(() => {
    writeFlag(INTRO_KEY, '1');
    setIntroOpen(false);
    openPicker();
  }, [openPicker]);
  const closeIntro = useCallback(() => setIntroOpen(false), []);

  const retryFailed = useCallback(() => {
    itemsRef.current = itemsRef.current.map(i => (i.status === 'error' ? { ...i, status: 'waiting' as const, error: '' } : i));
    setItems(itemsRef.current);
    void drain();
  }, [drain]);

  const groupIntoWork = useCallback(async (title: string) => {
    const ids = itemsRef.current.map(i => i.photoId).filter((v): v is number => v != null);
    if (ids.length < 2) return;
    try {
      const s = await seriesApi.create({ title: title.trim() || `${ids.length}장 작업`, draft: true });
      const seriesId = s?.id ?? null;
      if (seriesId) for (let i = 0; i < ids.length; i++) await seriesApi.addPhoto(seriesId, ids[i], i);
      setGroup({ seriesId, error: '' });
    } catch {
      setGroup({ seriesId: null, error: '작업으로 묶지 못했어요. 내 작업에서 다시 묶어 주세요.' });
    }
  }, []);

  const undoAll = useCallback(async () => {
    const done = itemsRef.current.filter(i => i.status === 'done' && i.photoId != null);
    let removed = 0;
    for (const it of done) {
      try { await photoApi.remove(it.photoId); removed++; patch(it.key, { status: 'removed', photoId: null }); }
      catch { /* 남은 건 그대로 — 사진 상세에서 지울 수 있다 */ }
    }
    setUndone(removed);
    trackEvent('upload_undo', { count: removed });
  }, [patch]);

  const removeOne = useCallback(async (key: string) => {
    const it = itemsRef.current.find(i => i.key === key);
    if (!it || it.status === 'uploading' || it.status === 'removed') return false;
    if (it.status === 'done' && it.photoId != null) {
      try { await photoApi.remove(it.photoId); } catch { return false; }
      trackEvent('upload_undo', { count: 1 });
    }
    patch(key, { status: 'removed', photoId: null });
    // 다 빼면 알림도 닫는다
    if (!itemsRef.current.some(i => i.status !== 'removed') && !runningRef.current) clearBatch();
    return true;
  }, [patch, clearBatch]);

  const dismiss = useCallback(() => { if (!runningRef.current) clearBatch(); }, [clearBatch]);

  // 로그아웃하면 정리
  useEffect(() => { if (!user?.id && !runningRef.current) clearBatch(); }, [user?.id, clearBatch]);

  // 어느 화면에서나 사진을 끌어 놓으면 올린다(자체 업로드 영역이 있는 화면 제외)
  const ownDrop = OWN_DROP.some(r => r.test(pathname));
  useEffect(() => {
    if (!user?.id || ownDrop) return;
    const over = (e: DragEvent) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.files?.length) return;
      e.preventDefault();
      addFiles(e.dataTransfer.files);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, [user?.id, ownDrop, addFiles]);

  // 올리는 중에 창을 닫으려 하면 확인
  useEffect(() => {
    if (!running) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [running]);

  const finished = items.length > 0 && !items.some(i => i.status === 'waiting' || i.status === 'uploading');

  const value = useMemo<UploadCtx>(() => ({
    items, notices, running, finished, introOpen, firstBatch, group, undone,
    pickPhotos, confirmIntro, closeIntro, addFiles, retryFailed, groupIntoWork, undoAll, removeOne, dismiss,
  }), [items, notices, running, finished, introOpen, firstBatch, group, undone,
    pickPhotos, confirmIntro, closeIntro, addFiles, retryFailed, groupIntoWork, undoAll, removeOne, dismiss]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <input
        ref={inputRef} type="file" multiple accept={ACCEPT_TYPES.join(',')}
        aria-hidden="true" tabIndex={-1}
        style={{ position: 'fixed', left: -9999, width: 1, height: 1, opacity: 0 }}
        onChange={e => { addFiles(e.target.files); e.target.value = ''; }}
      />
    </Ctx.Provider>
  );
}
