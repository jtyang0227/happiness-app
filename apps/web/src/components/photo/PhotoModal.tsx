import React, { useState, useEffect, useRef } from 'react';
import { photoApi } from '../../services/api';
import { MOOD_COLORS, COLORS } from '../../constants/colors';
import { useAuth } from '../../contexts/AuthContext';
import CommentsSection from './CommentsSection';
import ReportModal from './ReportModal';
import { trackView } from '../../utils/trackView';
import BoardPickerModal from '../moodboard/BoardPickerModal';
import SimilarPhotos from './SimilarPhotos';
import MoodTag from './MoodTag';
import { toast } from '../../utils/toast';
import { apiErrorMessage } from '../../utils/errorMessage';

export default function PhotoModal({ photo: initial, onClose, onUpdated }: { photo?: any; onClose?: (...args: any[]) => any; onUpdated?: (...args: any[]) => any }) {
  const { user } = useAuth();
  const [photo, setPhoto] = useState(initial);
  const [liking, setLiking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [boardPickerOpen, setBoardPickerOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const panelRef = useRef(null);
  // 손가락을 뗄 때 열리면(픽셀 전시장 액자) 곧이어 오는 click이 배경에 떨어져 바로 닫힌다 — 열린 직후의 배경 클릭은 무시
  const openedAt = useRef(0);
  if (!openedAt.current) openedAt.current = Date.now();
  const narrow = useNarrow();

  const mood = photo.colorMood && MOOD_COLORS[photo.colorMood];

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  // 모달로 연 것도 사진 조회로 센다 (작가 본인 제외). "비슷한 사진"으로 넘어간 사진도 각각 센다.
  useEffect(() => {
    trackView({ ownerId: photo?.memberId, viewerId: user?.id, eventType: 'PHOTO_VIEW', targetType: 'PHOTO', targetId: photo?.id });
  }, [photo?.id, photo?.memberId, user?.id]);

  // 비슷한 사진을 고르면 모달을 닫지 않고 그 사진으로 바꾼다 (Cosmos처럼 이어서 둘러보기)
  const handleSimilar = (next) => {
    setPhoto(next);
    setReportSubmitted(false);
    panelRef.current?.scrollTo({ top: 0 });
  };

  // 예전 구현은 존재하지 않는 photoApi.like/save를 호출해 항상 예외 → catch에서 화면 숫자만 올려
  // 실제로는 아무것도 저장되지 않았다. 실제 API(likePhoto/savePhoto)로 호출하고 실패는 사용자에게 알린다.
  const runAction = async (key, call, countField, busy, setBusy) => {
    if (busy) return;
    if (!user?.id) { toast('로그인 후 이용할 수 있어요.', { kind: 'info' }); return; }
    setBusy(true);
    try {
      await call(photo.id, user.id);
      const updated = { ...photo, [countField]: (photo[countField] || 0) + 1 };
      setPhoto(updated);
      onUpdated?.(updated);
    } catch (e) {
      toast(apiErrorMessage(e, `${key}에 실패했어요. 잠시 후 다시 시도해주세요.`), { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const handleLike = () => runAction('좋아요', photoApi.likePhoto, 'likesCount', liking, setLiking);
  const handleSave = () => runAction('저장', photoApi.savePhoto, 'savesCount', saving, setSaving);

  return (
    <div
      onClick={() => { if (Date.now() - openedAt.current < 350) return; onClose(); }}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.88)',
        zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        // 가로로 눕힌 아이폰에서 노치·둥근 모서리 쪽으로 붙지 않게(세로에선 0이라 그대로)
        padding: narrow ? '12px max(12px, env(safe-area-inset-right, 0px)) 12px max(12px, env(safe-area-inset-left, 0px))'
          : '20px max(20px, env(safe-area-inset-right, 0px)) 20px max(20px, env(safe-area-inset-left, 0px))',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: COLORS.darkSurface,
          borderRadius: 16,
          display: 'flex',
          // 좁은 화면: 사진 위·정보 아래로 쌓고 창 전체를 스크롤 (예전엔 가로 배치라 사진이 80px 띠로 눌렸다)
          flexDirection: narrow ? 'column' : 'row',
          width: '100%',
          maxWidth: 1060,
          maxHeight: narrow ? 'calc(var(--app-vh) * 0.88)' : 'calc(var(--app-vh) * 0.92)',
          overflow: narrow ? 'auto' : 'hidden',
          position: 'relative',
          boxShadow: '0 24px 80px rgba(0,0,0,0.7)',
        }}
      >
        {/* 닫기 버튼 */}
        <button
          onClick={onClose}
          style={{
            position: narrow ? 'sticky' : 'absolute', top: 12, right: 12, zIndex: 10,
            ...(narrow ? { alignSelf: 'flex-end', marginBottom: -46, marginRight: 12 } : {}),
            background: 'rgba(0,0,0,0.55)', border: 'none',
            color: '#fff', width: 34, height: 34, borderRadius: '50%',
            cursor: 'pointer', fontSize: 17,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >✕</button>

        {/* 좌: 이미지 */}
        <div style={{
          flex: narrow ? 'none' : 3,
          minWidth: 0,
          background: COLORS.darkBg,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          minHeight: narrow ? 200 : 360,
          overflow: 'hidden',
        }}>
          <img
            src={photo.imageUrl || photo.image}
            alt={photo.title}
            style={{ maxWidth: '100%', maxHeight: narrow ? 'calc(var(--app-vh) * 0.6)' : 'calc(var(--app-vh) * 0.92)', objectFit: 'contain', display: 'block' }}
          />
        </div>

        {/* 우: 정보 패널 */}
        <div style={{
          width: narrow ? '100%' : 320, flexShrink: 0,
          display: 'flex', flexDirection: 'column',
          borderLeft: narrow ? 'none' : `1px solid ${COLORS.darkBorder}`,
          overflow: narrow ? 'visible' : 'hidden',
        }}>
          {/* 제목/설명 */}
          <div style={{ padding: '24px 20px 16px', borderBottom: `1px solid ${COLORS.darkBorder}`, flexShrink: 0 }}>
            {mood && (
              <div style={{ marginBottom: 10 }}><MoodTag mood={mood} tone="dark" /></div>
            )}
            <h2 style={{ fontSize: 17, fontWeight: 800, color: COLORS.darkText, margin: 0, lineHeight: 1.4 }}>
              {photo.title}
            </h2>
            {photo.description && (
              <p style={{ color: COLORS.darkTextSub, fontSize: 13, lineHeight: 1.6, margin: '10px 0 0' }}>
                {photo.description}
              </p>
            )}
            {photo.createdAt && (
              <p style={{ color: COLORS.darkTextSub, fontSize: 11, margin: '8px 0 0' }}>
                {new Date(photo.createdAt).toLocaleDateString('ko-KR')}
              </p>
            )}
          </div>

          {/* 좋아요 / 저장 */}
          <div style={{ display: 'flex', gap: 8, padding: '14px 20px', borderBottom: `1px solid ${COLORS.darkBorder}`, flexShrink: 0 }}>
            <ActionBtn
              onClick={handleLike}
              disabled={liking}
              label={`좋아요 ${photo.likesCount || 0}`}
            />
            <ActionBtn
              onClick={handleSave}
              disabled={saving}
              label={`저장 ${photo.savesCount || 0}`}
            />
            <ActionBtn
              onClick={() => (user?.id ? setBoardPickerOpen(true) : toast('로그인 후 보드에 담을 수 있어요.', { kind: 'info' }))}
              label="보드에"
            />
          </div>

          {/* 비슷한 사진 + 댓글 */}
          <div ref={panelRef} style={{ flex: narrow ? 'none' : 1, overflowY: narrow ? 'visible' : 'auto', padding: '14px 20px 18px' }}>
            <div style={{ marginBottom: 18 }}>
              <SimilarPhotos photoId={photo.id} theme="dark" columns={3} onSelect={handleSimilar} />
            </div>
            <CommentsSection photoId={photo.id} currentUser={user} theme="dark" />

            {reportSubmitted ? (
              <div style={{ marginTop: 16, fontSize: 12, color: COLORS.darkTextSub }}>
                ✓ 신고가 접수되었습니다.
              </div>
            ) : user?.id && photo.memberId !== user.id && (
              <button
                onClick={() => setReportOpen(true)}
                style={{
                  marginTop: 16, background: 'none', border: 'none',
                  color: COLORS.darkTextSub, fontSize: 12, cursor: 'pointer', padding: 0,
                }}
              >이 사진 신고하기</button>
            )}
          </div>
        </div>
      </div>

      {boardPickerOpen && <BoardPickerModal photoId={photo.id} onClose={() => setBoardPickerOpen(false)} />}
      {reportOpen && (
        <ReportModal
          photoId={photo.id}
          onClose={() => setReportOpen(false)}
          onSubmitted={() => setReportSubmitted(true)}
        />
      )}
    </div>
  );
}

// 좋아요·저장·보드 — Cosmos 모노크롬: 색 대신 같은 중립 테두리 버튼
function ActionBtn({ onClick, disabled, label }: { onClick?: (...args: any[]) => any; disabled?: any; label?: any }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        flex: 1, padding: '9px 4px',
        background: COLORS.darkElevated,
        color: COLORS.darkText,
        border: `1px solid ${COLORS.darkBorder}`,
        borderRadius: 999,
        cursor: disabled ? 'not-allowed' : 'pointer',
        fontWeight: 700, fontSize: 13,
        opacity: disabled ? 0.6 : 1,
        transition: 'background 0.15s',
      }}
    >{label}</button>
  );
}

// 768px 미만이면 true — 사진·정보를 세로로 쌓는다 (Header와 같은 경계)
function useNarrow() {
  const query = '(max-width: 767px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const on = () => setNarrow(mql.matches);
    on();
    mql.addEventListener('change', on);
    return () => mql.removeEventListener('change', on);
  }, []);
  return narrow;
}
