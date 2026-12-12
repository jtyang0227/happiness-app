import React, { useEffect, useRef, useState } from 'react';
import { COLORS } from '../../constants/colors';
import { moodboardApi } from '../../services/moodboardApi';
import { toast } from '../../utils/toast';
import Button from '../common/Button';
import BottomSheet from '../common/BottomSheet';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 보드에 담기 — 사진 한 장을 내 무드보드들에 넣고 빼는 시트 (WORK_QUEUE 5, 2026-12-11 하단 시트·알림 C안).
 * 누르면 바로 서버 반영(낙관적, 실패 시 롤백·시트 안 오류) + 위쪽 알림 "담았어요 · 되돌리기".
 * 맨 아래 버튼으로 새 보드 이름을 받아 만들고 바로 담는다.
 */
export default function BoardPickerModal({ photoId, onClose }: { photoId?: any; onClose?: (...args: any[]) => any }) {
  const [boards, setBoards] = useState(null);   // null = 로딩
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [composing, setComposing] = useState(false);
  const mounted = useRef(true);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mounted.current = true;
    moodboardApi.list(photoId)
      .then(list => { if (mounted.current) setBoards(list); })
      .catch(() => { if (mounted.current) { setBoards([]); setError('보드를 불러오지 못했어요.'); } });
    return () => { mounted.current = false; };
  }, [photoId]);

  useEffect(() => { if (composing) nameRef.current?.focus(); }, [composing]);

  const patch = (id, contains) => {
    if (!mounted.current) return;
    setBoards(bs => bs?.map(b => b.id === id && Boolean(b.containsPhoto) !== contains
      ? { ...b, containsPhoto: contains, itemCount: b.itemCount + (contains ? 1 : -1) } : b));
  };

  // 되돌리기 — 시트가 이미 닫혔어도 서버에는 반영한다
  const undo = async (board, wasAdded) => {
    patch(board.id, !wasAdded);
    try {
      if (wasAdded) await moodboardApi.removePhoto(board.id, photoId);
      else await moodboardApi.addPhoto(board.id, photoId);
    } catch (e) {
      patch(board.id, wasAdded);
      toast(apiErrorMessage(e, '되돌리지 못했어요. 다시 시도해 주세요.'), { kind: 'error' });
    }
  };

  const toggle = async (board) => {
    if (busyId) return;
    const next = !board.containsPhoto;
    setBusyId(board.id);
    setError('');
    patch(board.id, next);
    try {
      if (next) await moodboardApi.addPhoto(board.id, photoId);
      else await moodboardApi.removePhoto(board.id, photoId);
      toast(next ? `「${board.name}」에 담았어요` : `「${board.name}」에서 뺐어요`, {
        action: { label: '되돌리기', onClick: () => undo(board, next) },
      });
    } catch (err) {
      patch(board.id, !next);
      if (mounted.current) setError(apiErrorMessage(err, '저장하지 못했어요. 다시 시도해 주세요.'));
    } finally {
      if (mounted.current) setBusyId(null);
    }
  };

  const createAndAdd = async (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name || creating) return;
    setCreating(true);
    setError('');
    try {
      const created = await moodboardApi.create(name);
      await moodboardApi.addPhoto(created.id, photoId);
      if (mounted.current) {
        setBoards(bs => [{ id: created.id, name: created.name, itemCount: 1, containsPhoto: true, previewPhotos: [] }, ...(bs || [])]);
        setNewName('');
        setComposing(false);
      }
      toast(`새 보드 「${created.name}」에 담았어요`);
    } catch (err) {
      if (mounted.current) setError(apiErrorMessage(err, '보드를 만들지 못했어요.'));
    } finally {
      if (mounted.current) setCreating(false);
    }
  };

  const footer = (
    <div style={{ padding: '12px 20px 20px', borderTop: `1px solid ${COLORS.border}` }}>
      {error && <div role="alert" style={{ color: COLORS.dangerText, fontSize: 13, paddingBottom: 10 }}>{error}</div>}
      {composing ? (
        <form onSubmit={createAndAdd} style={{ display: 'flex', gap: 8 }}>
          <input ref={nameRef} value={newName} onChange={e => setNewName(e.target.value)} maxLength={50}
            placeholder="새 보드 이름 (예: 봄 웨딩 레퍼런스)" aria-label="새 보드 이름"
            style={{ flex: 1, minWidth: 0, height: 44, boxSizing: 'border-box', border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: '0 12px', fontSize: 16, color: COLORS.text, background: COLORS.surface, outline: 'none' }} />
          <Button type="submit" loading={creating} disabled={!newName.trim()}>
            {creating ? '만드는 중' : '담기'}
          </Button>
        </form>
      ) : (
        <Button fullWidth onClick={() => setComposing(true)} style={{ borderRadius: 999 }}>＋ 새 보드 만들고 담기</Button>
      )}
    </div>
  );

  return (
    <BottomSheet title="보드에 담기" onClose={onClose} footer={footer}>
      <style>{`
        .board-row { transition: background 0.12s ease; }
        .board-row:hover { background: ${COLORS.surfaceDim}; }
        .board-row:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: -2px; }
      `}</style>
      <div style={{ padding: '0 8px 8px' }}>
        {boards === null ? (
          <div style={{ padding: '24px 12px', color: COLORS.textMuted, fontSize: 14 }}>불러오는 중…</div>
        ) : boards.length === 0 ? (
          <div style={{ padding: '16px 12px 8px', color: COLORS.textSecondary, fontSize: 14, lineHeight: 1.6 }}>
            아직 보드가 없어요. 아래 버튼으로 첫 보드를 만들어 보세요.
          </div>
        ) : boards.map(b => (
          <button key={b.id} type="button" className="board-row" role="checkbox" aria-checked={Boolean(b.containsPhoto)}
            onClick={() => toggle(b)} disabled={busyId === b.id}
            style={{
              width: '100%', minHeight: 60, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', border: 'none',
              borderRadius: 12, background: 'transparent', cursor: 'pointer', textAlign: 'left', font: 'inherit',
            }}>
            <span style={{ width: 44, height: 44, borderRadius: 10, overflow: 'hidden', flexShrink: 0, background: COLORS.fill }}>
              {b.previewPhotos?.[0] && <img src={b.previewPhotos[0]} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: COLORS.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.name}</span>
              <span style={{ fontSize: 12, color: COLORS.textSecondary }}>사진 {b.itemCount}장</span>
            </span>
            <span aria-hidden="true" style={{
              width: 22, height: 22, borderRadius: 6, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              border: `1.5px solid ${b.containsPhoto ? COLORS.primary : COLORS.textHint}`,
              background: b.containsPhoto ? COLORS.primary : COLORS.surface,
            }}>
              {b.containsPhoto && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3"><path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </span>
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}
