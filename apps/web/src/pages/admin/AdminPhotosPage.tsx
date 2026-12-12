import React, { useState, useEffect, useRef } from 'react';
import AdminLayout from '../../components/layout/AdminLayout';
import { photoApi } from '../../services/api';
import { GENRE_META, GENRE_LIST, COLORS } from '../../constants/colors';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { apiErrorMessage } from '../../utils/errorMessage';

function GenrePopover({ photo, onSave, onClose }: { photo?: any; onSave?: (...args: any[]) => any; onClose?: (...args: any[]) => any }) {
  const [selected, setSelected] = useState(photo.genre || '');
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  return (
    <div ref={ref} style={{
      position: 'absolute', right: 0, top: '100%', zIndex: 100,
      background: '#fff', border: `1.5px solid ${COLORS.border}`, borderRadius: 12,
      padding: 12, boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
      minWidth: 240,
    }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.textMuted, marginBottom: 8 }}>장르 선택</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        <button onClick={() => setSelected('')} style={{
          padding: '4px 10px', borderRadius: 16, fontSize: 11, cursor: 'pointer',
          border: `1.5px solid ${!selected ? '#111111' : COLORS.border}`,
          background: !selected ? '#F2F2F2' : '#fff',
          color: !selected ? '#111111' : COLORS.textMuted, fontWeight: !selected ? 700 : 400,
        }}>미분류</button>
        {GENRE_LIST.map(({ code, emoji, label, color, bg }) => (
          <button key={code} onClick={() => setSelected(code)} style={{
            padding: '4px 10px', borderRadius: 16, fontSize: 11, cursor: 'pointer',
            border: `1.5px solid ${selected === code ? color : COLORS.border}`,
            background: selected === code ? bg : '#fff',
            color: selected === code ? color : COLORS.textMuted,
            fontWeight: selected === code ? 700 : 400,
          }}>{emoji} {label}</button>
        ))}
      </div>
      <button
        onClick={() => onSave(selected || null)}
        style={{
          width: '100%', padding: '7px 0', borderRadius: 8, border: 'none',
          background: '#111111', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer',
        }}
      >저장</button>
    </div>
  );
}

export default function AdminPhotosPage() {
  const [photos, setPhotos]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [deleting, setDeleting] = useState(null);
  const [saving, setSaving]   = useState(null);
  const [popoverOpen, setPopoverOpen] = useState(null);

  useEffect(() => {
    photoApi.getAll({ sortBy: 'createdAt', order: 'desc' })
      .then(res => setPhotos(res?.data ?? (Array.isArray(res) ? res : [])))
      .catch(() => setPhotos([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = photos.filter(p =>
    !search ||
    p.title?.toLowerCase().includes(search.toLowerCase()) ||
    p.memberName?.toLowerCase().includes(search.toLowerCase())
  );

  const handleDelete = async (photo) => {
    if (!(await confirmDialog({ title: `「${photo.title || '제목 없음'}」 사진을 삭제할까요?`, message: '이 작업은 되돌릴 수 없어요.', confirmLabel: '삭제', danger: true }))) return;
    setDeleting(photo.id);
    try {
      await photoApi.remove(photo.id);
      setPhotos(prev => prev.filter(p => p.id !== photo.id));
    } catch (e) {
      toast(apiErrorMessage(e, '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'), { kind: 'error' });
    } finally {
      setDeleting(null);
    }
  };

  const handleGenreSave = async (photo, genreCode) => {
    setSaving(photo.id);
    setPopoverOpen(null);
    try {
      await photoApi.update(photo.id, { genre: genreCode });
      setPhotos(prev => prev.map(p => p.id === photo.id ? { ...p, genre: genreCode } : p));
    } catch (e) {
      toast(apiErrorMessage(e, '장르를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'), { kind: 'error' });
    } finally {
      setSaving(null);
    }
  };

  return (
    <AdminLayout currentPageTitle="사진 관리">
      <div style={{ maxWidth: 1100 }}>
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: COLORS.text, marginBottom: 4 }}>사진 관리</h1>
          <p style={{ fontSize: 13, color: COLORS.textMuted }}>
            총 {photos.length}장 ·&nbsp;
            미분류 {photos.filter(p => !p.genre).length}장
          </p>
        </div>

        <div style={{ marginBottom: 16 }}>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="제목 또는 작가명 검색..."
            style={{
              width: '100%', maxWidth: 360, padding: '9px 14px', borderRadius: 10,
              border: `1.5px solid ${COLORS.border}`, fontSize: 13, color: COLORS.text, outline: 'none',
            }}
          />
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: COLORS.textMuted }}>불러오는 중...</div>
        ) : (
          <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${COLORS.border}`, overflow: 'visible' }}>
            {filtered.length === 0 ? (
              <div style={{ padding: '40px 0', textAlign: 'center', color: COLORS.textMuted }}>결과 없음</div>
            ) : (
              <div>
                {filtered.map((p, i) => {
                  const genreMeta = p.genre ? GENRE_META[p.genre] : null;
                  return (
                    <div key={p.id} style={{
                      display: 'flex', gap: 14, alignItems: 'center', padding: '12px 16px',
                      borderBottom: i < filtered.length - 1 ? `1px solid ${COLORS.fill}` : 'none',
                    }}>
                      <img loading="lazy" decoding="async"
                        src={p.imageUrl128 || p.thumbnailUrl || p.imageUrl}
                        alt={p.title}
                        style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flexShrink: 0, background: '#f0f0f0' }}
                        onError={e => { (e.target as HTMLElement).style.display = 'none'; }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: COLORS.text, marginBottom: 2 }}>
                          {p.title || '제목 없음'}
                        </div>
                        <div style={{ fontSize: 11, color: COLORS.textMuted }}>
                          {p.memberName || '—'} · {p.createdAt ? new Date(p.createdAt).toLocaleDateString('ko-KR') : ''}
                          {p.colorMood && ` · ${p.colorMood}`}
                        </div>
                      </div>

                      {/* 장르 배지 + 편집 */}
                      <div style={{ position: 'relative', flexShrink: 0 }}>
                        <button
                          onClick={() => setPopoverOpen(popoverOpen === p.id ? null : p.id)}
                          disabled={saving === p.id}
                          style={{
                            padding: '4px 10px', borderRadius: 16, fontSize: 11, cursor: 'pointer',
                            border: `1.5px solid ${genreMeta ? genreMeta.color : COLORS.border}`,
                            background: genreMeta ? genreMeta.bg : COLORS.surfaceDim,
                            color: genreMeta ? genreMeta.color : COLORS.textMuted,
                            fontWeight: genreMeta ? 700 : 400,
                            display: 'flex', alignItems: 'center', gap: 4,
                          }}
                        >
                          {saving === p.id ? '...' : genreMeta ? `${genreMeta.emoji} ${genreMeta.label}` : '+ 장르'}
                        </button>
                        {popoverOpen === p.id && (
                          <GenrePopover
                            photo={p}
                            onSave={(code) => handleGenreSave(p, code)}
                            onClose={() => setPopoverOpen(null)}
                          />
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexShrink: 0 }}>
                        <span style={{ fontSize: 11, color: COLORS.textMuted }}>♡ {p.likesCount ?? 0}</span>
                        <a
                          href={`/photo/${p.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                            border: `1.5px solid ${COLORS.border}`, background: '#fff',
                            color: COLORS.textSecondary, cursor: 'pointer', textDecoration: 'none',
                          }}
                        >보기</a>
                        <button
                          onClick={() => handleDelete(p)}
                          disabled={deleting === p.id}
                          style={{
                            padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                            border: '1.5px solid #fecaca', background: deleting === p.id ? '#f0f0f0' : '#fff5f5',
                            color: '#e53e3e', cursor: deleting === p.id ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {deleting === p.id ? '...' : '삭제'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
