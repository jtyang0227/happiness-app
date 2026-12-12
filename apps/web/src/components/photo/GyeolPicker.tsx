import React, { useEffect, useRef, useState } from 'react';
import { COLORS, MOOD_COLORS } from '../../constants/colors';
import { MoodSwatch } from './MoodTag';
import { photoApi } from '../../services/api';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * GyeolPicker — 작가가 자기 사진의 결(colorMood)을 직접 고친다 (2026-12-04, 결 P0).
 * 자동 계산이 틀렸을 때만 쓰는 작은 버튼 + 11개 견본 목록. 저장은 기존 PUT /photos/{id} { colorMood }.
 */
export default function GyeolPicker({ photoId, value, onChange }: { photoId: number; value?: string | null; onChange: (mood: string) => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    // 모바일 하단 탭에 가리지 않게 목록 전체가 보이도록 살짝 스크롤
    popRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    const onDown = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const pick = async (mood: string) => {
    if (mood === value) { setOpen(false); return; }
    setSaving(mood); setError('');
    try {
      await photoApi.update(photoId, { colorMood: mood });
      onChange(mood);
      setOpen(false);
    } catch (err: any) {
      setError(apiErrorMessage(err, '결을 바꾸지 못했어요. 잠시 후 다시 해 주세요.'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div ref={boxRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => { setOpen(o => !o); setError(''); }}
        aria-expanded={open}
        aria-haspopup="true"
        style={{
          padding: '5px 10px', borderRadius: 999, border: `1px dashed ${COLORS.border}`,
          background: 'transparent', color: COLORS.textSecondary, fontSize: 12, fontWeight: 500, cursor: 'pointer',
        }}
      >
        {value ? '결 바꾸기' : '결 정하기'}
      </button>
      {open && (
        <div ref={popRef} role="group" aria-label="사진의 결 고르기" style={{
          scrollMarginBottom: 110,
          position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 20, width: 236,
          background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 12,
          boxShadow: '0 8px 24px rgba(0,0,0,0.10)', padding: 10,
        }}>
          <div style={{ fontSize: 12, color: COLORS.textMuted, margin: '2px 4px 8px', lineHeight: 1.4 }}>
            자동으로 고른 결이 사진과 다르면 바꿔 주세요.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            {Object.entries(MOOD_COLORS).map(([key, m]: [string, any]) => {
              const active = key === value;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  disabled={!!saving}
                  onClick={() => pick(key)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, padding: '7px 8px', borderRadius: 8,
                    border: `1px solid ${active ? COLORS.text : 'transparent'}`,
                    background: active ? COLORS.fill : 'transparent',
                    color: COLORS.text, fontSize: 13, fontWeight: active ? 700 : 500, textAlign: 'left',
                    cursor: saving ? 'default' : 'pointer', opacity: saving && saving !== key ? 0.5 : 1,
                  }}
                >
                  <MoodSwatch color={m.dot} size={10} />
                  {saving === key ? '저장 중' : m.label}
                </button>
              );
            })}
          </div>
          {error && <div role="alert" style={{ marginTop: 8, fontSize: 12, color: COLORS.dangerText }}>{error}</div>}
        </div>
      )}
    </div>
  );
}
