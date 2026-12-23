import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { photoApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { MOOD_COLORS, COLORS } from '../constants/colors';
import { BP } from '../constants/breakpoints';
import GenreBadge, { SubGenreBadges } from '../components/photo/GenreBadge';
import CommentsSection from '../components/photo/CommentsSection';
import ColorPalette from '../components/photo/ColorPalette';
import PhotoViewer from '../components/photo/PhotoViewer';
import PhotoNavigation from '../components/photo/PhotoNavigation';
import ShareButton from '../components/photo/ShareButton';
import RelatedPhotos from '../components/photo/RelatedPhotos';
import SimilarPhotos from '../components/photo/SimilarPhotos';
import ReportModal from '../components/photo/ReportModal';
import useColorExtraction from '../hooks/useColorExtraction';
import { trackView } from '../utils/trackView';
import MagazineViewer from '../components/magazine/MagazineViewer';
import BoardPickerModal from '../components/moodboard/BoardPickerModal';
import MoodTag from '../components/photo/MoodTag';
import GyeolPicker from '../components/photo/GyeolPicker';
import { confirmDialog } from '../utils/confirm';
import { toast } from '../utils/toast';
import { apiErrorMessage } from '../utils/errorMessage';

export default function PhotoDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [photo, setPhoto] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [saved, setSaved] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [boardPickerOpen, setBoardPickerOpen] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < BP.md);
  const [isTablet, setIsTablet] = useState(window.innerWidth >= BP.md && window.innerWidth < BP.lg);

  // 전체화면 뷰어
  const [viewerOpen, setViewerOpen] = useState(false);
  // 매거진 뷰어
  const [magazineOpen, setMagazineOpen] = useState(false);

  // 내가 이미 좋아요·저장했는지 — 예전엔 항상 꺼진 상태로 시작해, 새로고침 후 누르면 "이미 좋아요" 400으로 실패했다
  useEffect(() => {
    if (!user?.id || !id) return;
    let cancelled = false;
    photoApi.getLikes(id)
      .then(res => { if (!cancelled) setLiked((res?.data ?? []).some(l => String(l.memberId) === String(user.id))); })
      .catch(() => {});
    photoApi.getSaved(user.id)
      .then(res => { if (!cancelled) setSaved((res?.data ?? []).some(p => String(p.id) === String(id))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [id, user?.id]);

  // 같은 작가 사진 목록 (네비게이션 + 관련사진)
  const [photoList, setPhotoList] = useState([]);
  const [relatedPhotos, setRelatedPhotos] = useState([]);

  // 컬러 팔레트
  const { colors: palette, loading: paletteLoading } = useColorExtraction(
    photo?.imageUrl || photo?.image
  );

  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth < BP.md);
      setIsTablet(window.innerWidth >= BP.md && window.innerWidth < BP.lg);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true); setError('');
      try {
        const res = await photoApi.getOne(id);
        if (!cancelled) {
          const found = res?.data;
          if (found) {
            setPhoto(found);
            // 서버 필드는 likesCount — 예전 코드는 likeCount를 읽어 항상 0부터 시작했다
            setLikeCount(found.likesCount ?? 0);
            trackView({ ownerId: found.memberId, viewerId: user?.id, eventType: 'PHOTO_VIEW', targetType: 'PHOTO', targetId: found.id });
          } else {
            setError('사진을 찾을 수 없습니다.');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.response?.status === 404
            ? '사진을 찾을 수 없습니다.'
            : '사진을 불러오는데 실패했습니다.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  // 같은 작가 사진 목록 로드 (네비게이션 + 관련 사진용)
  useEffect(() => {
    if (!photo) return;
    const memberId = photo.memberId || photo.member?.id;
    if (!memberId) return;
    photoApi.getByMember(memberId)
      .then(res => {
        const list = res.data ?? [];
        setPhotoList(list);
        setRelatedPhotos(list.filter(p => String(p.id) !== String(id)).slice(0, 6));
      })
      .catch(() => {});
  }, [photo, id]);

  const handleLike = () => {
    const next = !liked;
    setLiked(next);
    setLikeCount(c => c + (next ? 1 : -1));
    if (user?.id) {
      if (next) photoApi.likePhoto(id, user.id).catch(() => {});
      else photoApi.unlikePhoto(id, user.id).catch(() => {});
    }
  };

  const handleSave = () => {
    const next = !saved;
    setSaved(next);
    if (user?.id) {
      if (next) photoApi.savePhoto(id, user.id).catch(() => {});
      else photoApi.unsavePhoto(id, user.id).catch(() => {});
    }
  };

  const handleDelete = async () => {
    if (!(await confirmDialog({ title: '이 사진을 삭제할까요?', message: '삭제하면 되돌릴 수 없어요.', confirmLabel: '삭제', danger: true }))) return;
    setDeleting(true);
    try {
      await photoApi.remove(id);
      navigate('/explore');
    } catch (e) {
      toast(apiErrorMessage(e, '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'), { kind: 'error' });
      setDeleting(false);
    }
  };

  const handleNavigate = useCallback((targetId) => {
    navigate(`/photo/${targetId}`);
  }, [navigate]);

  // 전체화면 뷰어 네비게이션
  const viewerIdx  = photoList.findIndex(p => String(p.id) === String(id));
  const viewerPrev = viewerIdx > 0 ? photoList[viewerIdx - 1] : null;
  const viewerNext = viewerIdx !== -1 && viewerIdx < photoList.length - 1 ? photoList[viewerIdx + 1] : null;

  if (loading) {
    return (
      <div style={centerStyle}>
        <div style={{
          width: 36, height: 36, borderRadius: '50%',
          border: `3px solid ${COLORS.border}`,
          borderTopColor: COLORS.primary,
          animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (error || !photo) {
    return (
      <div style={{ ...centerStyle, flexDirection: 'column', gap: 12 }}>
        <div style={{ color: COLORS.dangerText, fontSize: 16 }}>{error || '사진을 찾을 수 없습니다.'}</div>
        <button onClick={() => navigate('/explore')} style={primaryBtn}>사진 둘러보기로 돌아가기</button>
      </div>
    );
  }

  const mood = photo.colorMood && MOOD_COLORS[photo.colorMood];
  const authorName = photo.memberName || photo.member?.name || '익명';
  const authorAvatar = photo.memberAvatarUrl || photo.member?.avatarUrl;
  const createdAt = photo.createdAt ? new Date(photo.createdAt).toLocaleDateString('ko-KR') : '';
  const isOwner = user?.id && (photo.memberId === user.id || photo.member?.id === user.id);

  const imageSection = (
    <div style={{
      flex: isMobile ? 'none' : isTablet ? '0 0 52%' : '0 0 58%',
      background: COLORS.galleryBg,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: isMobile ? 280 : '100%',
      position: 'relative',
    }}>
      <img
        src={photo.imageUrl || photo.image}
        alt={photo.title}
        onClick={() => setViewerOpen(true)}
        style={{
          maxWidth: '100%', maxHeight: isMobile ? 400 : '90vh',
          objectFit: 'contain', display: 'block',
          cursor: 'zoom-in',
        }}
      />
      {/* 이전/다음 네비게이션 오버레이 */}
      <PhotoNavigation
        currentId={id}
        photoList={photoList}
        onNavigate={handleNavigate}
      />
      {/* 전체화면 힌트 */}
      <div style={{
        position: 'absolute', bottom: 10, right: 12,
        fontSize: 10, color: 'rgba(255,255,255,0.35)',
        background: 'rgba(0,0,0,0.4)', borderRadius: 6, padding: '3px 7px',
        pointerEvents: 'none',
      }}>
        클릭하여 전체화면
      </div>
    </div>
  );

  const infoSection = (
    <div style={{
      flex: 1, padding: isMobile ? '20px 20px 32px' : '28px 28px',
      overflowY: 'auto', background: COLORS.surface,
      borderLeft: isMobile ? 'none' : `1px solid ${COLORS.border}`,
    }}>
      {/* 작가 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
        <div style={{
          width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
          background: COLORS.primary,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#fff', fontSize: 13, fontWeight: 700, overflow: 'hidden',
        }}>
          {authorAvatar
            ? <img src={authorAvatar} alt={authorName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : authorName.charAt(0)
          }
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>{authorName}</div>
          {createdAt && <div style={{ fontSize: 12, color: COLORS.textMuted }}>{createdAt}</div>}
        </div>
        {isOwner && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            <button onClick={() => navigate(`/photo/${id}/edit`)} style={miniBtn}>수정</button>
            <button onClick={handleDelete} disabled={deleting} style={{ ...miniBtn, color: COLORS.dangerText }}>
              {deleting ? '...' : '삭제'}
            </button>
          </div>
        )}
      </div>

      {/* 제목 */}
      <h1 style={{ fontSize: 20, fontWeight: 800, color: COLORS.text, marginBottom: 8, lineHeight: 1.3 }}>
        {photo.title || '제목 없음'}
      </h1>

      {/* 무드 배지 + 장르 배지 */}
      {(mood || photo.genre || isOwner) && (
        <div style={{ marginBottom: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {mood && (
            <MoodTag mood={mood} style={{ padding: '5px 10px', border: `1px solid ${COLORS.border}`, borderRadius: 999 }} />
          )}
          {isOwner && (
            <GyeolPicker
              photoId={photo.id}
              value={photo.colorMood}
              onChange={(m) => setPhoto(prev => (prev ? { ...prev, colorMood: m } : prev))}
            />
          )}
          {photo.genre && (
            <GenreBadge genre={photo.genre} />
          )}
          {photo.subGenres && (
            <SubGenreBadges subGenres={photo.subGenres} />
          )}
        </div>
      )}

      {/* 설명 */}
      {photo.description && (
        <p style={{ fontSize: 14, color: COLORS.textSecondary, lineHeight: 1.7, marginBottom: 18 }}>
          {photo.description}
        </p>
      )}

      {/* 액션 버튼 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        <button onClick={handleLike} style={{
          flex: '1 0 auto', padding: '10px 12px', borderRadius: 10,   // 글자 폭 이하로 줄지 않게("보드에 담기"가 잘렸다)
          border: `1.5px solid ${liked ? COLORS.danger : COLORS.border}`,
          background: liked ? '#fff0f0' : COLORS.surface,
          color: liked ? COLORS.dangerText : COLORS.textSecondary,
          cursor: 'pointer', fontWeight: 700, fontSize: 13, transition: 'all 0.15s',
        }}>
          {liked ? '♥' : '♡'} 좋아요 {likeCount > 0 && likeCount}
        </button>
        <button onClick={handleSave} style={{
          flex: '1 0 auto', padding: '10px 12px', borderRadius: 10,   // 글자 폭 이하로 줄지 않게("보드에 담기"가 잘렸다)
          border: `1.5px solid ${saved ? COLORS.primary : COLORS.border}`,
          background: saved ? COLORS.primaryLight : COLORS.surface,
          color: saved ? COLORS.primary : COLORS.textSecondary,
          cursor: 'pointer', fontWeight: 700, fontSize: 13, transition: 'all 0.15s',
        }}>
          {saved ? '★' : '☆'} 저장 {photo.savesCount > 0 && photo.savesCount}
        </button>
        <ShareButton url={window.location.href} title={photo.title} theme="light" />
        {/* 자주 안 쓰는 동작(보드·매거진·인쇄·신고)은 "더 보기" 안으로 — 예전엔 버튼 7개가 두 줄로 섞였다 */}
        <div style={{ position: 'relative' }} className="no-print">
          <button
            type="button"
            onClick={() => setMoreOpen(o => !o)}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            aria-label="더 보기"
            style={{
              width: 44, height: 40, borderRadius: 10, border: `1.5px solid ${COLORS.border}`, background: COLORS.surface,
              color: COLORS.textSecondary, cursor: 'pointer', fontSize: 18, fontWeight: 700, lineHeight: 1,
            }}
          >⋯</button>
          {moreOpen && (
            <>
              <div onClick={() => setMoreOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 20 }} />
              <div role="menu" style={{
                position: 'absolute', right: 0, top: 46, zIndex: 21, minWidth: 180, padding: 6, borderRadius: 12,
                background: COLORS.surface, border: `1px solid ${COLORS.border}`, boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
              }}>
                {[
                  { label: '보드에 담기', on: () => (user?.id ? setBoardPickerOpen(true) : navigate('/login')) },
                  { label: '매거진으로 보기', on: () => setMagazineOpen(true) },
                  { label: '인쇄하기', on: () => window.print() },
                  ...(user?.id && photo.memberId !== user.id ? [{ label: '신고하기', on: () => setReportOpen(true), danger: true }] : []),
                ].map(item => (
                  <button key={item.label} type="button" role="menuitem"
                    onClick={() => { setMoreOpen(false); item.on(); }}
                    style={{
                      display: 'block', width: '100%', minHeight: 44, padding: '0 12px', borderRadius: 8, border: 'none',
                      background: 'transparent', textAlign: 'left', cursor: 'pointer', fontSize: 14, fontWeight: 600,
                      color: item.danger ? COLORS.dangerText : COLORS.text,
                    }}>
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {reportSubmitted && (
        <div style={{
          background: COLORS.successTonal, color: COLORS.success,
          fontSize: 13, fontWeight: 600, padding: '10px 14px',
          borderRadius: 10, marginBottom: 18,
        }}>
          ✓ 신고가 접수되었습니다. 검토 후 처리 결과를 알려드릴게요.
        </div>
      )}

      {boardPickerOpen && <BoardPickerModal photoId={photo.id} onClose={() => setBoardPickerOpen(false)} />}
      {reportOpen && (
        <ReportModal
          photoId={photo.id}
          onClose={() => setReportOpen(false)}
          onSubmitted={() => setReportSubmitted(true)}
        />
      )}

      {/* 태그 */}
      {photo.tags && photo.tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 18 }}>
          {photo.tags.map(tag => (
            <span key={tag.id ?? tag} style={{
              padding: '3px 10px', borderRadius: 20,
              background: COLORS.fill, border: `1px solid ${COLORS.border}`,
              fontSize: 12, color: COLORS.textSecondary, fontWeight: 500,
            }}>
              #{tag.name ?? tag}
            </span>
          ))}
        </div>
      )}


      {/* 대표 컬러 팔레트 */}
      <div style={{ marginBottom: 16 }}>
        <ColorPalette colors={palette} loading={paletteLoading} theme="light" />
      </div>


      {/* 관련 사진 */}
      {relatedPhotos.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <RelatedPhotos photos={relatedPhotos} onPhotoClick={handleNavigate} />
        </div>
      )}

      <div style={{ marginBottom: 20 }}>
        <SimilarPhotos photoId={photo.id} theme="light" columns={6} onSelect={p => navigate(`/photo/${p.id}`)} />
      </div>

      {/* 댓글 */}
      <div style={{ borderTop: `1px solid ${COLORS.border}`, paddingTop: 20 }}>
        <CommentsSection photoId={id} currentUser={user} theme="light" />
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg }}>
      <style>{`
        @media print {
          header, nav, .no-print, .comments-section { display: none !important; }
          body { background: #fff !important; }
        }
      `}</style>

      {/* 뒤로가기 */}
      <button
        onClick={() => navigate(-1)}
        className="no-print"
        style={{
          position: 'fixed', top: isMobile ? 12 : 18, left: 16, zIndex: 100,
          background: 'rgba(0,0,0,0.55)',
          border: 'none', borderRadius: 20, padding: '7px 14px',
          color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: 5,
        }}
      >← 뒤로가기</button>

      {isMobile ? (
        <div style={{ paddingTop: 0 }}>
          {imageSection}
          {infoSection}
        </div>
      ) : (
        <div style={{ display: 'flex', height: 'calc(100vh - 60px)', maxHeight: '92vh', marginTop: 60 }}>
          {imageSection}
          {infoSection}
        </div>
      )}

      {/* 전체화면 뷰어 */}
      <PhotoViewer
        isOpen={viewerOpen}
        imageUrl={photo.imageUrl || photo.image}
        title={photo.title}
        onClose={() => setViewerOpen(false)}
        onPrev={viewerPrev ? () => { setViewerOpen(false); handleNavigate(viewerPrev.id); } : undefined}
        onNext={viewerNext ? () => { setViewerOpen(false); handleNavigate(viewerNext.id); } : undefined}
        hasPrev={!!viewerPrev}
        hasNext={!!viewerNext}
      />

      {/* 매거진 뷰어 */}
      {magazineOpen && (
        <MagazineViewer
          photos={photoList.length > 0 ? photoList : [photo]}
          initialIndex={Math.max(0, photoList.findIndex(p => String(p.id) === String(photo.id)))}
          title={photo.title}
          onClose={() => setMagazineOpen(false)}
        />
      )}
    </div>
  );
}

const centerStyle: React.CSSProperties = {
  display: 'flex', justifyContent: 'center', alignItems: 'center',
  minHeight: '70vh',
};
const primaryBtn: React.CSSProperties = {
  padding: '10px 20px', background: COLORS.primary, color: '#fff',
  border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600,
};
const miniBtn: React.CSSProperties = {
  minHeight: 36, padding: '0 14px', borderRadius: 8, fontSize: 13, fontWeight: 600,
  border: `1px solid ${COLORS.border}`, background: COLORS.surface,
  color: COLORS.textSecondary, cursor: 'pointer',
};
