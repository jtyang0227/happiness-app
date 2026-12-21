import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GalleryAvatar, GalleryLayout, GalleryPoint, GalleryRoom, GalleryTheme, PhotoResponse } from '@happiness/api-contract';
import { COLORS } from '../constants/colors';
import { useAuth } from '../contexts/AuthContext';
import { galleryApi } from '../services/galleryApi';
import { photoApi } from '../services/api';
import Button from '../components/common/Button';
import SegmentedControl from '../components/common/SegmentedControl';
import BottomSheet from '../components/common/BottomSheet';
import { toast } from '../utils/toast';
import { confirmDialog } from '../utils/confirm';
import { apiErrorMessage } from '../utils/errorMessage';
import AvatarPreview from '../components/pixel/AvatarPreview';
import AvatarPicker, { avatarLabel } from '../components/pixel/AvatarPicker';
import RoomEditorCanvas, { type CellGhost } from '../components/pixel/RoomEditorCanvas';
import { useRoomKeys } from '../components/pixel/useRoomKeys';
import PixelRoom, { type RoomController } from '../components/pixel/PixelRoom';
import {
  DEFAULT_AVATAR, HALLS, LIMITS, ROOMS, THEMES, addPartition, describeCell, ensureHall, eraseAt, hangFrame, isPhotoFrame, photoFrameCount, starterLayout,
  layoutProblem, movePartition, npcSpot, partTiles, partitionAt, partitionsOf, removeFrame, removePartition, replaceFramePhoto, rotatePartition,
  readAvatar, setSpawn, slidePartition, unreachableFrames, wallSet, type EditResult,
} from '../components/pixel/galleryLogic';
import { THEME_META } from '../components/pixel/pixelArt';

/**
 * 픽셀 전시장 꾸미기 (/gallery/edit, 로그인) — DESIGN_PROMPT_pixel-gallery.md 2번·3차.
 * 노들 전시장 1·2 고르기, 가벽 놓기·끌어서 밀기·돌리기·빼기, 액자 걸기·지우기·시작 자리, 되돌리기 30번, 바닥 색,
 * 캐릭터 만들기, 미리 걸어 보기, 공개·링크 복사.
 * PC·휴대폰 편의(12-21): 격자는 화면 높이 안의 상자(안에서 끌어 이동), 윗줄에 되돌리기·다시 하기·크기, 아랫줄에 고른 가벽 단추,
 * PC는 단축키(Ctrl+Z·Ctrl+Shift+Z·Ctrl+S·1~4·R·Delete)와 마우스 올린 칸 미리 보기.
 */

type Tool = 'part' | 'frame' | 'erase' | 'spawn';
type Picker = { x: number; y: number; frameIndex: number | null };

const TOOL_HINT: Record<Tool, string> = {
  part: '빈 바닥을 누르면 가벽을 놓아요. 가벽을 끌면 밀려서 따라오고, 누르면 골라서 돌리거나 뺄 수 있어요.',
  frame: '기본 그림(＋)이나 벽·가벽을 누르면 걸 사진을 골라요. 걸린 액자를 누르면 사진을 바꾸거나 뗄 수 있어요.',
  erase: '액자나 가벽을 눌러 빼요. 액자가 걸린 칸은 액자부터 떼요. 전시장 기본 벽은 그대로예요.',
  spawn: '방문객이 처음 서는 칸을 골라요.',
};
const UNDO_MAX = 30;
/** 격자 한 칸 크기 단계(px) — 맨 앞은 '전체 보기'(상자에 맞춤), 휴대폰은 24로 시작 */
const CELL_STEPS = [18, 24, 32];
const PHONE_CELL = 24;
const TOOLS: Tool[] = ['part', 'frame', 'erase', 'spawn'];
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
/** 격자 상자의 최대 높이 — 도구 줄·윗줄·아랫줄·저장 막대(휴대폰은 하단 탭까지)가 한 화면에 같이 보이게 */
const boxMaxHeight = () => {
  if (typeof window === 'undefined') return 480;
  const phone = window.innerWidth < 768;
  return Math.max(280, window.innerHeight - (phone ? 360 : 380));
};
/** 키 순서와 상관없이 같은지(서버 응답은 키가 정렬돼 온다) */
const canon = (v: unknown) => JSON.stringify(v, (_k, val) => (val && typeof val === 'object' && !Array.isArray(val)
  ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  : val));
const sameLayout = (a: GalleryLayout | null, b: GalleryLayout | null) => canon(a) === canon(b);
const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

const sectionTitle: React.CSSProperties = { margin: '0 0 10px', fontSize: 14, fontWeight: 700, color: COLORS.text };
/** 격자 상자(어두운 면) 안의 단추 */
const barBtn: React.CSSProperties = {
  minWidth: 40, width: 40, height: 40, borderRadius: 10, border: `1px solid ${COLORS.darkBorder}`, background: COLORS.darkElevated, color: COLORS.darkText,
  fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0,
};
const off = (disabled: boolean): React.CSSProperties => (disabled ? { opacity: 0.35, cursor: 'default' } : {});

export default function PixelGalleryEditPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const profileName: string | null = user?.profileName || null;

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [layout, setLayout] = useState<GalleryLayout | null>(null);
  const [avatar, setAvatar] = useState<GalleryAvatar>(DEFAULT_AVATAR);
  const [published, setPublished] = useState(false);
  const [saved, setSaved] = useState<{ layout: GalleryLayout | null; avatar: GalleryAvatar | null; published: boolean } | null>(null);
  const [tab, setTab] = useState<'room' | 'avatar'>('room');
  const [tool, setTool] = useState<Tool>('part');
  const [selected, setSelected] = useState<number | null>(null);
  /** 사람이 고른 칸 크기 — 'fit'은 전체 보기 */
  const [cellPref, setCellPref] = useState<number | 'fit'>(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? PHONE_CELL : 'fit'));
  const [boxW, setBoxW] = useState(() => (typeof window === 'undefined' ? 600 : Math.min(window.innerWidth, 1040) - 44 - (window.innerWidth >= 1024 ? 340 : 0)));
  const [maxH, setMaxH] = useState(boxMaxHeight);
  const [undo, setUndo] = useState<GalleryLayout[]>([]);
  const [redo, setRedo] = useState<GalleryLayout[]>([]);
  const [cursor, setCursor] = useState<GalleryPoint | null>(null);
  const [notice, setNotice] = useState('');
  const [picker, setPicker] = useState<Picker | null>(null);
  const [myPhotos, setMyPhotos] = useState<PhotoResponse[] | null>(null);
  const [photosError, setPhotosError] = useState('');
  const [knownPhotos, setKnownPhotos] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<GalleryLayout | null>(null);
  const layoutRef = useRef<GalleryLayout | null>(null);
  layoutRef.current = layout;
  const drag = useRef<{ index: number; base: GalleryLayout; off: GalleryPoint; error: string } | null>(null);
  const previewCtl = useRef<RoomController | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const touch = useMemo(isTouch, []);
  const mod = useMemo(() => (isMac() ? '⌘' : 'Ctrl'), []);

  useEffect(() => {
    let alive = true;
    galleryApi.getMine()
      .then(g => {
        if (!alive) return;
        const l = ensureHall(g.layout);
        setLayout(l);
        setAvatar(readAvatar(g.avatar));
        setPublished(g.published);
        setSaved({ layout: g.layout, avatar: g.avatar, published: g.published });
        const urls: Record<number, string> = {};
        g.photos.forEach(p => { urls[p.id] = p.thumbnailUrl || p.imageUrl; });
        setKnownPhotos(urls);
        setStatus('ready');
      })
      .catch(() => { if (alive) setStatus('error'); });
    return () => { alive = false; };
  }, []);

  const dirty = !!saved && (!sameLayout(saved.layout, layout) || canon(readAvatar(saved.avatar)) !== canon(avatar) || saved.published !== published);

  useEffect(() => {
    if (!dirty) return undefined;
    const fn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', fn);
    return () => window.removeEventListener('beforeunload', fn);
  }, [dirty]);

  const loadPhotos = useCallback(() => {
    if (!user?.id) return;
    setPhotosError('');
    photoApi.getByMember(user.id)
      .then(res => {
        const list: PhotoResponse[] = res?.data ?? [];
        setMyPhotos(list);
        setKnownPhotos(prev => {
          const next = { ...prev };
          list.forEach(p => { next[p.id] = p.thumbnailUrl || p.imageUrl; });
          return next;
        });
      })
      .catch(err => setPhotosError(apiErrorMessage(err, '사진을 불러오지 못했어요.')));
  }, [user?.id]);

  const say = (msg: string) => setNotice(msg);

  const commit = (next: GalleryLayout, before: GalleryLayout) => {
    if (sameLayout(next, before)) return;
    setUndo(u => [...u, before].slice(-UNDO_MAX));
    setRedo([]);
    setLayout(next);
  };

  /** 결과 반영 — 바뀌면 되돌리기 한 칸, 막힌 이유는 알림으로 */
  const apply = (r: EditResult, done?: (next: GalleryLayout) => void) => {
    const cur = layoutRef.current;
    if (!r || !cur) return;
    if ('error' in r) { say(r.error); toast(r.error, { kind: 'info' }); return; }
    commit(r.layout, cur);
    layoutRef.current = r.layout;
    done?.(r.layout);
  };

  const partsLeft = (l: GalleryLayout) => (l.room ? HALLS[l.room].partitions : 0) - partitionsOf(l).length;

  const onTap = (p: GalleryPoint) => {
    const cur = layoutRef.current;
    if (!cur) return;
    if (tool === 'part') {
      const pi = partitionAt(cur, p.x, p.y);
      if (pi >= 0) {
        const next = pi === selected ? null : pi;
        setSelected(next);
        say(next == null ? '가벽 고르기를 풀었어요.' : `가벽 ${pi + 1}을 골랐어요. 끌거나 아래 단추로 밀고 돌려요.`);
        return;
      }
      if (wallSet(cur).has(`${p.x},${p.y}`)) { say('전시장 기본 벽은 옮길 수 없어요. 빈 바닥을 누르면 가벽을 놓아요.'); return; }
      apply(addPartition(cur, p.x, p.y), (next) => {
        setSelected(partitionsOf(next).length - 1);
        say(`가벽을 놓았어요. 남은 가벽 ${partsLeft(next)}개.`);
      });
      return;
    }
    if (tool === 'erase') {
      apply(eraseAt(cur, p.x, p.y), () => { setSelected(null); say('뺐어요.'); });
      return;
    }
    if (tool === 'spawn') {
      apply(setSpawn(cur, p.x, p.y), (next) => say(`${describeCell(next, p.x, p.y)}로 옮겼어요.`));
      return;
    }
    // 액자: 걸린 액자면 바꾸기·떼기, 아니면 새로 걸 수 있는지 먼저 본다
    const at = cur.frames.findIndex(f => f.x === p.x && f.y === p.y);
    if (at >= 0) {
      setPicker({ x: p.x, y: p.y, frameIndex: at });
    } else {
      const check = hangFrame(cur, p.x, p.y, 1);
      if (check && 'error' in check) { apply(check); return; }
      setPicker({ x: p.x, y: p.y, frameIndex: null });
    }
    if (!myPhotos) loadPhotos();
  };

  const canDrag = (p: GalleryPoint) => tool === 'part' && !!layoutRef.current && partitionAt(layoutRef.current, p.x, p.y) >= 0;

  /** 가벽 끌기 — 매번 끌기 시작 모습에서 목표 자리까지 밀어 본다(되돌아가면 제자리), 손을 떼면 되돌리기 한 칸 */
  const onDragStart = (p: GalleryPoint) => {
    const cur = layoutRef.current;
    if (!cur) return;
    const index = partitionAt(cur, p.x, p.y);
    if (index < 0) return;
    const part = partitionsOf(cur)[index];
    drag.current = { index, base: cur, off: { x: p.x - part.x, y: p.y - part.y }, error: '' };
    setSelected(index);
  };

  const onDragMove = (p: GalleryPoint) => {
    const d = drag.current;
    if (!d) return;
    const r = slidePartition(d.base, d.index, p.x - d.off.x, p.y - d.off.y);
    const next = !r ? d.base : 'layout' in r ? r.layout : null;
    if (r && 'error' in r) d.error = r.error;
    if (next) { setLayout(next); layoutRef.current = next; }
  };

  const onDragEnd = () => {
    const d = drag.current;
    drag.current = null;
    const cur = layoutRef.current;
    if (!d || !cur) return;
    if (!sameLayout(d.base, cur)) {
      setUndo(u => [...u, d.base].slice(-UNDO_MAX));
      setRedo([]);
      say(`가벽 ${d.index + 1}을 옮겼어요.`);
    } else if (d.error) {
      say(d.error);
      toast(d.error, { kind: 'info' });
    }
  };

  /** 고른 가벽 — 한 칸 밀기·돌리기·빼기 */
  const nudge = (dx: number, dy: number) => {
    const cur = layoutRef.current;
    if (!cur || selected == null) return;
    apply(movePartition(cur, selected, dx, dy), () => say('한 칸 밀었어요.'));
  };
  const rotate = () => {
    const cur = layoutRef.current;
    if (!cur || selected == null) return;
    apply(rotatePartition(cur, selected), () => say('돌렸어요.'));
  };
  const removeSelected = () => {
    const cur = layoutRef.current;
    if (!cur || selected == null) return;
    const next = removePartition(cur, selected);
    commit(next, cur);
    setSelected(null);
    say(`가벽을 뺐어요. 남은 가벽 ${partsLeft(next)}개.`);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (tool !== 'part' || selected == null) return false;
    const d = ARROWS[e.key];
    if (d) { e.preventDefault(); nudge(d[0], d[1]); return true; }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.code === 'KeyR') { e.preventDefault(); rotate(); return true; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return true; }
    if (e.key === 'Escape') { e.preventDefault(); setSelected(null); say('가벽 고르기를 풀었어요.'); return true; }
    return false;
  };

  const doUndo = () => {
    const cur = layoutRef.current;
    if (!undo.length || !cur) return;
    const prev = undo[undo.length - 1];
    setUndo(undo.slice(0, -1));
    setRedo(r => [...r, cur].slice(-UNDO_MAX));
    setLayout(prev);
    layoutRef.current = prev;
    setSelected(null);
    say('한 번 되돌렸어요.');
  };
  const doRedo = () => {
    const cur = layoutRef.current;
    if (!redo.length || !cur) return;
    const next = redo[redo.length - 1];
    setRedo(redo.slice(0, -1));
    setUndo(u => [...u, cur].slice(-UNDO_MAX));
    setLayout(next);
    layoutRef.current = next;
    setSelected(null);
    say('되돌린 것을 다시 했어요.');
  };

  /** 마우스를 올린 칸에서 지금 도구가 할 일 — 놓일 가벽·걸 자리·빠질 것 */
  const ghost = (p: GalleryPoint): CellGhost | null => {
    const cur = layoutRef.current;
    if (!cur || drag.current) return null;
    const fi = cur.frames.findIndex(f => f.x === p.x && f.y === p.y);
    const pi = partitionAt(cur, p.x, p.y);
    if (tool === 'part') {
      if (pi >= 0 || wallSet(cur).has(`${p.x},${p.y}`)) return null;
      const r = addPartition(cur, p.x, p.y);
      if (!r || !('layout' in r)) return null;
      const parts = partitionsOf(r.layout);
      return { tiles: partTiles(parts[parts.length - 1]), tone: 'add' };
    }
    if (tool === 'frame') {
      if (fi >= 0) return { tiles: [p], tone: 'pick' };
      const r = hangFrame(cur, p.x, p.y, 1);
      return r && 'layout' in r ? { tiles: [p], tone: 'add' } : null;
    }
    if (tool === 'erase') {
      if (fi >= 0) return { tiles: [p], tone: 'remove' };
      return pi >= 0 ? { tiles: partTiles(partitionsOf(cur)[pi]), tone: 'remove' } : null;
    }
    const r = setSpawn(cur, p.x, p.y);
    return r && 'layout' in r ? { tiles: [p], tone: 'add' } : null;
  };

  const pickPhoto = (photo: PhotoResponse) => {
    const cur = layoutRef.current;
    if (!cur || !picker) return;
    if (picker.frameIndex != null) {
      const wasDefault = !isPhotoFrame(cur.frames[picker.frameIndex]);
      commit(replaceFramePhoto(cur, picker.frameIndex, photo.id), cur);
      say(wasDefault ? '기본 그림을 내 사진으로 바꿨어요.' : '액자 사진을 바꿨어요.');
    } else {
      apply(hangFrame(cur, picker.x, picker.y, photo.id), (next) => say(`액자를 걸었어요(${next.frames.length}/${LIMITS.frames}).`));
    }
    setPicker(null);
  };

  const takeDown = () => {
    const cur = layoutRef.current;
    if (!cur || picker?.frameIndex == null) return;
    commit(removeFrame(cur, picker.frameIndex), cur);
    say('액자를 뗐어요.');
    setPicker(null);
  };

  const changeRoom = async (room: GalleryRoom) => {
    const cur = layoutRef.current;
    if (!cur || cur.room === room) return;
    // 기본 그림만 걸린 처음 모습이면 묻지 않는다
    const used = partitionsOf(cur).length + photoFrameCount(cur);
    if (used > 0 && !(await confirmDialog({
      title: `${HALLS[room].label}로 바꾸면 처음 모습으로 돌아가요`,
      message: '가벽과 건 사진이 빠지고 기본 그림이 다시 걸려요. 바닥 색과 캐릭터는 그대로예요. 되돌리기로 다시 살릴 수 있어요.',
      confirmLabel: '바꾸기',
    }))) return;
    const next = starterLayout(room, cur.theme ?? 'wood');
    commit(next, cur);
    layoutRef.current = next;
    setSelected(null);
    say(`${HALLS[room].label}(${HALLS[room].area}㎡)로 바꿨어요.`);
  };

  const changeTheme = (theme: GalleryTheme) => {
    const cur = layoutRef.current;
    if (!cur || cur.theme === theme) return;
    commit({ ...cur, theme }, cur);
  };

  const save = async () => {
    if (!layout) return;
    const problem = layoutProblem(layout);
    if (problem) { say(problem); toast(problem, { kind: 'error' }); return; }
    if (published && photoFrameCount(layout) === 0) {
      const msg = '내 사진을 한 장 이상 걸어야 공개할 수 있어요.';
      say(msg);
      toast(msg, { kind: 'error' });
      return;
    }
    setSaving(true);
    try {
      const g = await galleryApi.saveMine({ layout, avatar, published });
      const l = g.layout ?? layout;
      setLayout(l);
      setSaved({ layout: l, avatar: g.avatar, published: g.published });
      setPublished(g.published);
      const canVisit = g.published && profileName;
      toast(g.published ? '저장했어요. 전시장이 열려 있어요.' : '저장했어요. 아직 나만 볼 수 있어요.', canVisit
        ? { action: { label: '보기', onClick: () => navigate(`/portfolio/${encodeURIComponent(profileName)}/gallery`) } }
        : {});
    } catch (err) {
      toast(apiErrorMessage(err, '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'), { kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const galleryUrl = profileName ? `${window.location.origin}/portfolio/${encodeURIComponent(profileName)}/gallery` : '';
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(galleryUrl);
      toast('링크를 복사했어요.');
    } catch {
      toast('복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.', { kind: 'error' });
    }
  };

  const visit = async () => {
    if (!profileName) return;
    if (dirty && !(await confirmDialog({ title: '저장하지 않은 변경이 있어요', message: '전시장에는 저장한 모습만 보여요. 그래도 이동할까요?', confirmLabel: '이동' }))) return;
    navigate(`/portfolio/${encodeURIComponent(profileName)}/gallery`);
  };

  const unreachable = useMemo(() => (layout ? unreachableFrames(layout) : []), [layout]);
  const previewNpc = useMemo(() => (preview ? npcSpot(preview) : null), [preview]);
  const previewUrls = useMemo(() => ({ ...knownPhotos }), [preview]); // eslint-disable-line react-hooks/exhaustive-deps
  const previewAvatar = useMemo(() => ({ ...avatar }), [preview]); // eslint-disable-line react-hooks/exhaustive-deps

  // 미리 걷기: 관람 화면과 같은 키(누르고 있으면 계속 걷기, +/− 확대), Esc로 닫기
  useRoomKeys(previewCtl, !!preview, (code) => {
    if (code !== 'Escape') return false;
    setPreview(null);
    return true;
  });
  useEffect(() => {
    if (!preview) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, [preview]);

  // 격자 상자 크기 — 너비는 상자를 재고, 높이는 화면에서 다른 줄을 뺀 만큼
  const roomShown = status === 'ready' && tab === 'room';
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!roomShown || !el) return undefined;
    const measure = () => { setBoxW(el.clientWidth - 12); setMaxH(boxMaxHeight()); };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, [roomShown]);

  // PC 단축키 — 되돌리기·다시 하기·저장·도구 바꾸기(창이 떠 있거나 글자를 치는 중이면 쉰다)
  const keys = useRef<{ undo: () => void; redo: () => void; save: () => void; pickTool: (t: Tool) => void; rotate: () => void; remove: () => void; clear: () => void; live: boolean; room: boolean; sel: boolean; dirty: boolean }>();
  keys.current = {
    undo: doUndo, redo: doRedo, save: () => { void save(); }, rotate, remove: removeSelected,
    pickTool: (t) => { setTool(t); if (t !== 'part') setSelected(null); },
    clear: () => { setSelected(null); say('가벽 고르기를 풀었어요.'); },
    live: status === 'ready' && !picker && !preview, room: tab === 'room', sel: tool === 'part' && selected != null, dirty: dirty && !saving,
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      if (!k?.live || e.defaultPrevented || e.altKey || document.querySelector('[aria-modal="true"]')) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyS') { e.preventDefault(); if (k.dirty) k.save(); return; }
        if (typing || !k.room) return;
        if (e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) k.redo(); else k.undo(); return; }
        if (e.code === 'KeyY') { e.preventDefault(); k.redo(); }
        return;
      }
      if (typing || !k.room || e.repeat) return;
      const digit = /^Digit([1-4])$/.exec(e.code);
      if (digit) { e.preventDefault(); k.pickTool(TOOLS[Number(digit[1]) - 1]); return; }
      if (!k.sel) return;
      if (e.code === 'KeyR') { e.preventDefault(); k.rotate(); return; }
      if (e.code === 'Delete') { e.preventDefault(); k.remove(); return; }
      if (e.code === 'Escape') { e.preventDefault(); k.clear(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (status === 'loading') {
    return <p role="status" style={{ maxWidth: 960, margin: '0 auto', padding: '40px 20px', fontSize: 14, color: COLORS.textMuted }}>전시장을 불러오는 중…</p>;
  }
  if (status === 'error' || !layout) {
    return (
      <div style={{ maxWidth: 960, margin: '0 auto', padding: '40px 20px' }}>
        <p style={{ fontSize: 15, color: COLORS.text }}>전시장을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>
        <Button variant="secondary" onClick={() => window.location.reload()}>다시 불러오기</Button>
      </div>
    );
  }

  const hall = HALLS[layout.room ?? 'hall1'];
  const partCount = partitionsOf(layout).length;
  const sel = tool === 'part' && selected != null ? partitionsOf(layout)[selected] : null;
  // 격자 크기 — 전체 보기는 상자 너비·높이에 다 들어오는 칸 크기, 그보다 큰 단계만 '크게'로 쓴다
  const fitCell = Math.max(8, Math.min(32, Math.floor(Math.min(boxW / layout.grid.w, (maxH - 12) / layout.grid.h))));
  const steps = [fitCell, ...CELL_STEPS.filter(c => c >= fitCell + 4)];
  const cell = cellPref !== 'fit' && cellPref >= fitCell + 4 ? cellPref : fitCell;
  const cellIdx = steps.indexOf(cell);
  const zoomCell = (dir: 1 | -1) => {
    const next = steps[Math.max(0, Math.min(steps.length - 1, cellIdx + dir))];
    setCellPref(next === fitCell ? 'fit' : next);
  };
  const scrolls = cell > fitCell;
  /** 키보드로 옮긴 칸이 상자 밖이면 보이게 민다 */
  const reveal = (p: GalleryPoint) => {
    const el = boxRef.current;
    if (!el || !scrolls) return;
    const x = p.x * cell;
    const y = p.y * cell;
    if (x < el.scrollLeft) el.scrollLeft = x - cell;
    else if (x + cell > el.scrollLeft + el.clientWidth - 12) el.scrollLeft = x + cell * 2 - el.clientWidth + 12;
    if (y < el.scrollTop) el.scrollTop = y - cell;
    else if (y + cell > el.scrollTop + el.clientHeight - 12) el.scrollTop = y + cell * 2 - el.clientHeight + 12;
  };
  const pickerFrame = picker?.frameIndex != null ? layout.frames[picker.frameIndex] : null;

  return (
    <div style={{ maxWidth: 1040, margin: '0 auto', padding: '24px 16px 0' }}>
      <style>{`
        .pg-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
        @media (min-width: 1024px) { .pg-grid { grid-template-columns: minmax(0, 1fr) 320px; align-items: start; } }
        @media (max-width: 479px) { .pg-partname { display: none; } }
        .pg-savebar { position: sticky; bottom: 16px; z-index: 5; }
        @media (max-width: 767px) { .pg-savebar { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); } }
      `}</style>

      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: COLORS.text }}>픽셀 전시장 꾸미기</h1>
          <p style={{ margin: '6px 0 0', fontSize: 14, color: COLORS.textSecondary, wordBreak: 'keep-all' }}>
            노들섬 노들갤러리 전시장에 가벽을 세우고 내 사진을 걸면, 방문객이 작은 캐릭터로 걸어 다니며 감상해요.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setPreview(layout)}>미리 걸어 보기</Button>
      </div>

      <SegmentedControl<'room' | 'avatar'> ariaLabel="꾸밀 것" value={tab} onChange={setTab} style={{ maxWidth: 360, marginBottom: 16 }}
        options={[{ value: 'room', label: '방' }, { value: 'avatar', label: '캐릭터' }]} />

      <p role="status" aria-live="polite" className="sr-only">{notice}</p>

      {tab === 'room' ? (
        <div className="pg-grid">
          <div>
            <SegmentedControl<GalleryRoom> ariaLabel="전시장" value={layout.room ?? 'hall1'} onChange={changeRoom} style={{ marginBottom: 12 }}
              options={ROOMS.map(r => ({ value: r, label: HALLS[r].label, sub: `${HALLS[r].area}㎡` }))} />
            <SegmentedControl<Tool> ariaLabel="도구" value={tool} onChange={(t) => { setTool(t); if (t !== 'part') setSelected(null); }} size="sm"
              options={[{ value: 'part', label: '가벽' }, { value: 'frame', label: '액자 걸기' }, { value: 'erase', label: '지우기' }, { value: 'spawn', label: '시작 자리' }]} />
            <p style={{ margin: '10px 0', fontSize: 13, color: COLORS.textSecondary, wordBreak: 'keep-all', lineHeight: 1.5, minHeight: '3em' }}>
              {TOOL_HINT[tool]}{scrolls ? ' 빈 곳을 끌면 화면이 움직여요.' : ''}
            </p>
            <div style={{ background: COLORS.darkBg, borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 6px 6px 12px', borderBottom: `1px solid ${COLORS.darkBorder}` }}>
                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, fontSize: 13, lineHeight: 1.3, color: COLORS.darkTextSub, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                  <span>가벽 {partCount}/{hall.partitions} · 액자 {layout.frames.length}/{LIMITS.frames}</span>
                  <span style={{ fontSize: 11 }}>사진 {photoFrameCount(layout)} · 기본 그림 {layout.frames.length - photoFrameCount(layout)}</span>
                </span>
                <div role="toolbar" aria-label="되돌리기와 격자 크기" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button type="button" onClick={doUndo} disabled={!undo.length} aria-label={`되돌리기${undo.length ? ` (${undo.length}번 남음)` : ''}`}
                    title={touch ? undefined : `되돌리기 (${mod}+Z)`} style={{ ...barBtn, fontSize: 18, ...off(!undo.length) }}>↶</button>
                  <button type="button" onClick={doRedo} disabled={!redo.length} aria-label="다시 하기"
                    title={touch ? undefined : `다시 하기 (${mod}+Shift+Z)`} style={{ ...barBtn, fontSize: 18, ...off(!redo.length) }}>↷</button>
                  <span aria-hidden="true" style={{ width: 1, height: 20, margin: '0 4px', background: COLORS.darkBorder }} />
                  <button type="button" onClick={() => zoomCell(-1)} disabled={cellIdx <= 0} aria-label={cellIdx === 1 ? '전체 보기' : '격자 작게'}
                    title={cellIdx === 1 ? '전체 보기' : '격자 작게'} style={{ ...barBtn, fontSize: 18, ...off(cellIdx <= 0) }}>−</button>
                  <button type="button" onClick={() => zoomCell(1)} disabled={cellIdx >= steps.length - 1} aria-label="격자 크게"
                    title="격자 크게" style={{ ...barBtn, fontSize: 18, ...off(cellIdx >= steps.length - 1) }}>＋</button>
                </div>
              </div>
              <div ref={boxRef} style={{ padding: 6, maxHeight: maxH, overflow: scrolls ? 'auto' : 'hidden', overscrollBehavior: 'contain' }}>
                <RoomEditorCanvas layout={layout} photoUrls={knownPhotos} avatar={avatar} cursor={cursor} selected={tool === 'part' ? selected : null}
                  cell={cell} ghost={ghost}
                  onCursor={(p) => { setCursor(p); reveal(p); say(describeCell(layout, p.x, p.y)); }}
                  onTap={onTap} canDrag={canDrag} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onKey={onKey}
                  warnFrames={unreachable}
                  label={`${hall.label} 격자, 가로 ${layout.grid.w}칸 세로 ${layout.grid.h}칸. 방향키로 칸을 옮기고 Enter로 지금 도구를 써요. 고른 가벽은 방향키로 밀고 R로 돌리고 Delete로 빼요.`} />
              </div>
              {tool === 'part' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minHeight: 56, padding: 8, borderTop: `1px solid ${COLORS.darkBorder}` }}>
                  {sel ? (
                    <div role="toolbar" aria-label={`가벽 ${(selected ?? 0) + 1} 다루기`} style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
                      <span className="pg-partname" style={{ fontSize: 13, fontWeight: 700, color: COLORS.darkText, padding: '0 6px', whiteSpace: 'nowrap' }}>가벽 {(selected ?? 0) + 1}</span>
                      {([['왼쪽으로 한 칸', '◀', -1, 0], ['위로 한 칸', '▲', 0, -1], ['아래로 한 칸', '▼', 0, 1], ['오른쪽으로 한 칸', '▶', 1, 0]] as const).map(([lbl, ch, dx, dy]) => (
                        <button key={lbl} type="button" aria-label={lbl} title={lbl} onClick={() => nudge(dx, dy)} style={{ ...barBtn, minWidth: 32, flexShrink: 1 }}>{ch}</button>
                      ))}
                      <button type="button" onClick={rotate} title={touch ? undefined : '돌리기 (R)'} style={{ ...barBtn, padding: '0 10px', width: 'auto', whiteSpace: 'nowrap' }}>돌리기</button>
                      <button type="button" onClick={removeSelected} title={touch ? undefined : '빼기 (Delete)'} style={{ ...barBtn, padding: '0 10px', width: 'auto', whiteSpace: 'nowrap', color: COLORS.danger }}>빼기</button>
                      <button type="button" aria-label="가벽 고르기 풀기" title="고르기 풀기" onClick={() => { setSelected(null); say('가벽 고르기를 풀었어요.'); }}
                        style={{ ...barBtn, marginLeft: 'auto' }}>✕</button>
                    </div>
                  ) : (
                    <span style={{ fontSize: 13, color: COLORS.darkTextSub, padding: '0 6px', wordBreak: 'keep-all' }}>
                      {partCount ? '가벽을 누르면 여기에 밀기·돌리기·빼기 단추가 나와요.' : '빈 바닥을 눌러 첫 가벽을 놓아 보세요.'}
                    </span>
                  )}
                </div>
              )}
            </div>
            {!touch && (
              <p style={{ margin: '8px 0 0', fontSize: 12, color: COLORS.textMuted, lineHeight: 1.6, wordBreak: 'keep-all' }}>
                단축키 — 1 가벽 · 2 액자 걸기 · 3 지우기 · 4 시작 자리 · {mod}+Z 되돌리기 · {mod}+Shift+Z 다시 하기 · {mod}+S 저장 · 고른 가벽은 방향키·R·Delete
              </p>
            )}
            {unreachable.length > 0 && (
              <p role="alert" style={{ margin: '8px 0 0', padding: '8px 12px', borderRadius: 10, background: COLORS.dangerTonal, color: COLORS.dangerText, fontSize: 13, wordBreak: 'keep-all' }}>
                시작 자리에서 걸어서 닿지 않는 액자가 {unreachable.length}개 있어요(빨간 테두리). 가벽을 밀어 길을 내 주세요.
              </p>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section>
              <h2 style={sectionTitle}>{hall.label} · {hall.size} · {hall.area}㎡</h2>
              <p style={{ margin: 0, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.6, wordBreak: 'keep-all' }}>
                노들섬 노들갤러리 {hall.label === '전시장 1' ? '1관' : '2관'}을 본떴어요. 실제 이동식 가벽은 {hall.partitionNote}(높이 2.45m)예요.
                한 칸은 1.25m, 가벽 하나는 두 칸이에요. 평면도에 있는 벽·기둥·출입문은 그대로 두고 가벽만 옮겨요.
              </p>
            </section>
            <section>
              <h2 style={sectionTitle}>바닥</h2>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {THEMES.map(t => (
                  <button key={t} type="button" aria-pressed={(layout.theme ?? 'wood') === t} onClick={() => changeTheme(t)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 40, padding: '0 12px 0 8px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14,
                      border: `1px solid ${(layout.theme ?? 'wood') === t ? COLORS.primary : COLORS.border}`, background: COLORS.surface, color: COLORS.text,
                      fontWeight: (layout.theme ?? 'wood') === t ? 700 : 500,
                    }}>
                    <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 6, background: `linear-gradient(135deg, ${THEME_META[t].floor[0]} 50%, ${THEME_META[t].floor[1]} 50%)`, border: `1px solid ${COLORS.border}` }} />
                    {THEME_META[t].label}
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h2 style={sectionTitle}>공개</h2>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: profileName ? 'pointer' : 'default' }}>
                <input type="checkbox" checked={published} disabled={!profileName} onChange={e => setPublished(e.target.checked)}
                  style={{ width: 20, height: 20, marginTop: 2, accentColor: COLORS.primary }} />
                <span style={{ fontSize: 14, color: COLORS.text, wordBreak: 'keep-all' }}>
                  전시장 열기
                  <span style={{ display: 'block', fontSize: 13, color: COLORS.textSecondary, marginTop: 2 }}>
                    {profileName ? '열면 내 페이지에 "픽셀 전시장"이 보여요. 내 사진을 한 장 이상 걸어야 해요.' : '내 페이지 주소를 정하면 전시장을 열 수 있어요.'}
                  </span>
                </span>
              </label>
              {!profileName && <Link to="/profile?tab=settings" style={{ display: 'inline-block', marginTop: 8, fontSize: 14, fontWeight: 700, color: COLORS.primary }}>내 페이지 주소 정하기 →</Link>}
              {profileName && saved?.published && (
                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  <Button variant="secondary" size="sm" onClick={visit}>전시장 보기</Button>
                  <Button variant="ghost" size="sm" onClick={copyLink}>링크 복사</Button>
                </div>
              )}
            </section>
          </div>
        </div>
      ) : (
        <div className="pg-grid">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 20, borderRadius: 16, background: COLORS.darkBg }}>
            <AvatarPreview avatar={avatar} scale={10} label={`내 캐릭터: ${avatarLabel(avatar)}`} />
            <div style={{ display: 'flex', gap: 16 }} aria-hidden="true">
              {(['left', 'up', 'right'] as const).map(d => <AvatarPreview key={d} avatar={avatar} dir={d} scale={4} />)}
            </div>
          </div>
          <AvatarPicker avatar={avatar} onChange={setAvatar} />
        </div>
      )}

      <div className="pg-savebar" style={{ marginTop: 20 }}>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px 10px 16px', borderRadius: 14,
          background: COLORS.surface, border: `1px solid ${COLORS.border}`, boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
        }}>
          <span style={{ fontSize: 13, color: dirty ? COLORS.text : COLORS.textMuted, fontWeight: dirty ? 600 : 400 }}>
            {dirty ? '저장하지 않은 변경이 있어요' : saved?.layout ? '모두 저장했어요' : '아직 저장한 전시장이 없어요'}
          </span>
          <Button onClick={save} loading={saving} disabled={!dirty || saving}>{saving ? '저장 중' : '저장'}</Button>
        </div>
      </div>

      {picker && (
        <BottomSheet title={!pickerFrame ? '걸 사진 고르기' : isPhotoFrame(pickerFrame) ? '액자 사진 바꾸기' : '기본 그림을 내 사진으로 바꾸기'} onClose={() => setPicker(null)} maxWidth={560}
          footer={pickerFrame ? (
            <div style={{ padding: '12px 20px 20px', borderTop: `1px solid ${COLORS.border}` }}>
              <Button variant="danger" fullWidth onClick={takeDown}>이 액자 떼기</Button>
            </div>
          ) : undefined}>
          <div style={{ padding: '8px 20px 20px' }}>
            {photosError ? (
              <div style={{ padding: '8px 0' }}>
                <p style={{ margin: '0 0 10px', fontSize: 14, color: COLORS.dangerText }}>{photosError}</p>
                <Button variant="secondary" size="sm" onClick={loadPhotos}>다시 불러오기</Button>
              </div>
            ) : !myPhotos ? (
              <p role="status" style={{ fontSize: 14, color: COLORS.textMuted }}>내 사진을 불러오는 중…</p>
            ) : myPhotos.length === 0 ? (
              <div style={{ padding: '8px 0' }}>
                <p style={{ margin: '0 0 10px', fontSize: 14, color: COLORS.textSecondary }}>걸 사진이 아직 없어요. 사진을 먼저 올려 주세요.</p>
                <Link to="/photo/new" style={{ fontSize: 14, fontWeight: 700, color: COLORS.primary }}>사진 올리기 →</Link>
              </div>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8 }}>
                {myPhotos.map(p => {
                  const current = pickerFrame?.photoId === p.id;
                  return (
                    <li key={p.id}>
                      <button type="button" onClick={() => pickPhoto(p)} aria-label={`${p.title || '제목 없는 사진'}${current ? ' (지금 걸린 사진)' : ''}`}
                        style={{ display: 'block', width: '100%', aspectRatio: '1', padding: 0, borderRadius: 10, overflow: 'hidden', cursor: 'pointer', background: COLORS.fill, border: current ? `3px solid ${COLORS.primary}` : `1px solid ${COLORS.border}` }}>
                        <img src={p.thumbnailUrl || p.imageUrl} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </BottomSheet>
      )}

      {preview && (
        <div role="dialog" aria-modal="true" aria-label="전시장 미리 걸어 보기" style={{ position: 'fixed', inset: 0, zIndex: 60, background: COLORS.darkBg }}>
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, height: 'calc(52px + env(safe-area-inset-top, 0px))', paddingTop: 'env(safe-area-inset-top, 0px)', zIndex: 2,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 8px 0 16px', background: COLORS.darkSurface, borderBottom: `1px solid ${COLORS.darkBorder}`, color: COLORS.darkText,
          }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>미리 걸어 보기 <span style={{ fontWeight: 400, fontSize: 13, color: COLORS.darkTextSub }}>· 저장 전 모습</span></span>
            <button type="button" onClick={() => setPreview(null)} autoFocus
              style={{ minHeight: 40, padding: '0 16px', borderRadius: 999, border: 'none', background: COLORS.darkAccent, color: COLORS.darkOnAccent, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
              닫기
            </button>
          </div>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 'calc(52px + env(safe-area-inset-top, 0px))' }}>
            <PixelRoom layout={preview} photoUrls={previewUrls} avatar={previewAvatar} npc={previewNpc}
              reducedMotion={!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches} controllerRef={previewCtl}
              onError={() => { toast('이 기기에서는 미리 보기를 열지 못했어요.', { kind: 'error' }); setPreview(null); }} />
            <div role="group" aria-label="확대와 축소" style={{ position: 'absolute', top: 12, right: 'calc(12px + env(safe-area-inset-right, 0px))', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <button type="button" aria-label="확대" onClick={() => previewCtl.current?.zoomBy(1)} style={{ ...barBtn, fontSize: 20 }}>＋</button>
              <button type="button" aria-label="축소" onClick={() => previewCtl.current?.zoomBy(-1)} style={{ ...barBtn, fontSize: 20 }}>−</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
