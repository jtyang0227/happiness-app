import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { photoApi } from '../services/api';
import { COLORS, MOOD_COLORS, GENRE_META } from '../constants/colors';
import { mq } from '../constants/breakpoints';
import Button from '../components/common/Button';
import { FormField, Input, Textarea } from '../components/common/Input';
import EmptyState from '../components/common/EmptyState';
import {
  EMPTY_PHOTO_EDIT_FORM, PhotoEditForm, PhotoSaleForm, formFromPhoto, formFromSale, formatPrice, toPhotoUpdate, toSale, validatePhotoEdit,
} from '../utils/photoEditForm';
import { apiErrorMessage } from '../utils/errorMessage';

/**
 * 사진 정보 수정(/photo/:id/edit) — 2026-12-06 편집기·보정 제거 후 남긴 가벼운 화면.
 * 이미지는 미리보기로만 보여 주고 다시 굽거나 올리지 않는다. 선택지는 예전 편집기 "정보 수정" 탭과 같다.
 */
const PAN_TYPES = [
  { value: '', label: '기본 (EDITORIAL)' },
  { value: 'FULL_BLEED', label: '전면 (Full Bleed)' },
  { value: 'SPLIT', label: '분할 (Split)' },
  { value: 'TRIPTYCH', label: '삼면 (Triptych)' },
  { value: 'FEATURE', label: '피처 (Feature)' },
  { value: 'PORTRAIT_FOCUS', label: '인물 포커스' },
  { value: 'FILM_STRIP', label: '필름 스트립' },
];

const RATIO_OPTIONS = ['4:3', '16:9', '1:1', '3:4', '2:3'];

const CSS = `
.photo-edit-grid { display: grid; grid-template-columns: 1fr; gap: 24px; }
${mq.tabletUp} { .photo-edit-grid { grid-template-columns: 1fr 1fr; align-items: start; } }
`;

function chip(active: boolean): React.CSSProperties {
  return {
    padding: '6px 12px', borderRadius: 999, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
    background: active ? COLORS.primary : COLORS.fill,
    color: active ? '#FFFFFF' : COLORS.textSecondary,
    border: `1px solid ${active ? COLORS.primary : COLORS.border}`,
  };
}

const selectStyle: React.CSSProperties = {
  width: '100%', padding: '10px 12px', borderRadius: 8, border: `1px solid ${COLORS.border}`,
  background: COLORS.surface, color: COLORS.text, fontSize: 14, fontFamily: 'inherit',
};

export default function PhotoEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [imageUrl, setImageUrl] = useState('');
  const [form, setForm] = useState<PhotoEditForm>(EMPTY_PHOTO_EDIT_FORM);
  /** 판매 정보 — 못 불러왔으면 null(칸을 숨기고 나머지는 그대로 고칠 수 있다) */
  const [sale, setSale] = useState<PhotoSaleForm | null>(null);
  const [savedSale, setSavedSale] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res: any = await photoApi.getOne(id!);
        const photo = res?.data;
        if (!alive) return;
        if (!photo) { setNotFound(true); return; }
        setImageUrl(photo.imageUrl || '');
        setForm(formFromPhoto(photo));
        photoApi.getSale(id!).then(r => {
          if (!alive) return;
          setSale(formFromSale(r.data));
          setSavedSale(JSON.stringify(r.data));
        }).catch(() => {});
      } catch {
        if (alive) setNotFound(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [id]);

  const set = <K extends keyof PhotoEditForm>(k: K, v: PhotoEditForm[K]) => {
    setError('');
    setForm(p => ({ ...p, [k]: v }));
  };

  const setSaleField = (part: Partial<PhotoSaleForm>) => {
    setError('');
    setSale(p => p && { ...p, ...part });
  };

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validatePhotoEdit(form);
    if (invalid) { setError(invalid); return; }
    setSaving(true);
    setError('');
    try {
      await photoApi.update(id!, toPhotoUpdate(form) as any);
      if (sale && JSON.stringify(toSale(sale)) !== savedSale) await photoApi.saveSale(id!, toSale(sale));
      navigate(`/photo/${id}`);
    } catch (err: any) {
      setError(apiErrorMessage(err, '저장에 실패했습니다.'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div style={{ maxWidth: 960, margin: '0 auto', padding: '24px 16px' }}>
        <div style={{ height: 28, width: 160, borderRadius: 6, background: COLORS.fill, marginBottom: 20 }} />
        <div style={{ height: 320, borderRadius: 12, background: COLORS.fill }} />
      </div>
    );
  }

  if (notFound) {
    return (
      <EmptyState
        title="사진을 찾을 수 없어요"
        description="삭제됐거나 주소가 잘못됐어요."
        actionLabel="둘러보기로"
        onAction={() => navigate('/explore')}
      />
    );
  }

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '24px 16px 48px' }}>
      <style>{CSS}</style>
      <h1 style={{ fontSize: 22, fontWeight: 700, color: COLORS.text, margin: '0 0 20px' }}>사진 정보 수정</h1>

      <form className="photo-edit-grid" onSubmit={handleSave} noValidate>
        <div>
          {imageUrl && (
            <img
              src={imageUrl}
              alt={form.title || '사진 미리보기'}
              style={{ width: '100%', maxHeight: 480, objectFit: 'contain', borderRadius: 12, background: COLORS.fill, display: 'block' }}
            />
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <FormField id="photo-title" label="제목" required error={error && !form.title.trim() ? error : undefined}>
            <Input id="photo-title" value={form.title} onChange={e => set('title', e.target.value)} placeholder="사진 제목" />
          </FormField>

          <FormField id="photo-desc" label="설명">
            <Textarea id="photo-desc" value={form.description} onChange={e => set('description', e.target.value)} placeholder="사진 설명 (선택)" rows={3} />
          </FormField>

          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 8 }}>장르</legend>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {Object.entries(GENRE_META).map(([code, meta]) => (
                <button key={code} type="button" aria-pressed={form.genre === code}
                  onClick={() => set('genre', form.genre === code ? '' : code)} style={chip(form.genre === code)}>
                  {meta.label}
                </button>
              ))}
            </div>
          </fieldset>

          <FormField id="photo-mood" label="컬러 무드">
            <select id="photo-mood" value={form.colorMood} onChange={e => set('colorMood', e.target.value)} style={selectStyle}>
              <option value="">선택 안 함</option>
              {Object.entries(MOOD_COLORS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </FormField>

          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend style={{ fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 8 }}>이미지 비율</legend>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {RATIO_OPTIONS.map(r => (
                <button key={r} type="button" aria-pressed={form.imageRatio === r}
                  onClick={() => set('imageRatio', r)} style={chip(form.imageRatio === r)}>{r}</button>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="photo-span" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 8 }}>
              <span>그리드 너비</span><span style={{ color: COLORS.textMuted, fontWeight: 400 }}>{form.gridColSpan}/12</span>
            </label>
            <input id="photo-span" type="range" min={1} max={12} value={form.gridColSpan}
              onChange={e => set('gridColSpan', Number(e.target.value))} style={{ width: '100%', accentColor: COLORS.primary }} />
          </div>

          <FormField id="photo-pan" label="판 유형 (매거진)">
            <select id="photo-pan" value={form.panType} onChange={e => set('panType', e.target.value)} style={selectStyle}>
              {PAN_TYPES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </FormField>

          {sale && (
            <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
              <legend style={{ fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 4 }}>판매 정보</legend>
              <p style={{ fontSize: 13, color: COLORS.textSecondary, margin: '0 0 12px', lineHeight: 1.5 }}>
                내 전시장을 열었을 때 관람객에게 보여요. 구매 문의는 인스타그램으로 받아요.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <FormField id="photo-price" label="가격(원)">
                  <Input id="photo-price" inputMode="numeric" autoComplete="off" value={sale.price} placeholder="예: 250,000"
                    onChange={e => setSaleField({ price: formatPrice(e.target.value) })} />
                </FormField>
                <FormField id="photo-size" label="크기">
                  <Input id="photo-size" maxLength={30} autoComplete="off" value={sale.size} placeholder="예: 50×70cm"
                    onChange={e => setSaleField({ size: e.target.value })} />
                </FormField>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 14, color: COLORS.text, cursor: 'pointer' }}>
                <input type="checkbox" checked={sale.sold} onChange={e => setSaleField({ sold: e.target.checked })}
                  style={{ width: 18, height: 18, accentColor: COLORS.primary }} />
                판매된 작품이에요
              </label>
            </fieldset>
          )}

          {error && form.title.trim() && (
            <div role="alert" style={{ fontSize: 13, color: COLORS.dangerText }}>{error}</div>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <Button type="button" variant="secondary" onClick={() => navigate(`/photo/${id}`)} disabled={saving} style={{ flexShrink: 0 }}>취소</Button>
            <Button type="submit" loading={saving} fullWidth>{saving ? '저장 중' : '저장'}</Button>
          </div>
        </div>
      </form>
    </div>
  );
}
