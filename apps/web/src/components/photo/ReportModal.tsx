import React, { useRef, useState } from 'react';
import { COLORS } from '../../constants/colors';
import { reportApi } from '../../services/api';
import { uploadImage } from '../../services/uploadApi';
import BottomSheet from '../common/BottomSheet';
import { toast } from '../../utils/toast';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 사진 신고 — 하단 시트(PC는 가운데 창). 사유는 한 줄씩 고르는 목록, 기타면 설명 필수.
 * DESIGN_PROMPTS/design/DESIGN_PROMPT_bottom-sheet-toast.md (2차)
 */
const REASONS = [
  { code: 'COPYRIGHT',     label: '저작권 침해' },
  { code: 'INAPPROPRIATE', label: '부적절한 콘텐츠' },
  { code: 'PRIVACY',       label: '개인정보 침해' },
  { code: 'SPAM',          label: '스팸' },
  { code: 'OTHER',         label: '기타' },
];

export default function ReportModal({ photoId, onClose, onSubmitted }: { photoId?: any; onClose?: (...args: any[]) => any; onSubmitted?: (...args: any[]) => any }) {
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const closeRef = useRef<(() => void) | null>(null);

  const requiresDetail = reason === 'OTHER';
  const canSubmit = Boolean(reason) && (!requiresDetail || detail.trim().length > 0) && !submitting && !uploading;

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const url = await uploadImage(file, 'reports');
      setEvidenceUrl(url);
    } catch (e) {
      setError(apiErrorMessage(e, '스크린샷을 올리지 못했어요. 다시 시도해 주세요.'));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError('');
    try {
      await reportApi.submit(photoId, {
        reason,
        detail: detail.trim() || null,
        evidenceUrl: evidenceUrl || null,
      });
      onSubmitted?.();
      toast('신고가 접수됐어요. 검토 후 결과를 알려 드릴게요.');
      closeRef.current?.();
    } catch (err) {
      const status = err.response?.status;
      setError(status === 429
        ? '신고 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'
        : (apiErrorMessage(err, '신고를 접수하지 못했어요. 다시 시도해 주세요.')));
    } finally {
      setSubmitting(false);
    }
  };

  const label: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, margin: '0 0 6px' };

  return (
    <BottomSheet
      title="사진 신고하기"
      onClose={() => onClose?.()}
      closeRef={closeRef}
      footer={(
        <div style={{ padding: '12px 20px 20px', borderTop: `1px solid ${COLORS.border}` }}>
          {error && (
            <p role="alert" style={{ margin: '0 0 10px', fontSize: 13, color: COLORS.dangerDark }}>{error}</p>
          )}
          <button type="button" onClick={handleSubmit} disabled={!canSubmit} style={{
            width: '100%', height: 52, border: 'none', borderRadius: 999, fontFamily: 'inherit', fontSize: 16, fontWeight: 600,
            background: canSubmit ? COLORS.dangerDark : COLORS.fill,
            color: canSubmit ? COLORS.surface : COLORS.textMuted,
            cursor: canSubmit ? 'pointer' : 'not-allowed',
          }}>{submitting ? '접수 중…' : '신고하기'}</button>
        </div>
      )}
    >
      <div style={{ padding: '4px 20px 16px' }}>
        <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
          <legend style={label}>어떤 문제인가요?</legend>
          <div role="radiogroup" aria-label="신고 사유">
            {REASONS.map((r, i) => {
              const active = reason === r.code;
              return (
                <button
                  key={r.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setReason(r.code)}
                  style={{
                    width: '100%', minHeight: 50, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit',
                    borderBottom: i < REASONS.length - 1 ? `1px solid ${COLORS.border}` : 'none',
                    fontSize: 15, fontWeight: active ? 600 : 400, color: COLORS.text, textAlign: 'left',
                  }}
                >
                  {r.label}
                  <span aria-hidden="true" style={{
                    width: 22, height: 22, borderRadius: '50%', boxSizing: 'border-box', flexShrink: 0,
                    border: active ? `7px solid ${COLORS.primary}` : '2px solid #D4D4D4',
                    transition: 'border 0.15s ease',
                  }} />
                </button>
              );
            })}
          </div>
        </fieldset>

        <label htmlFor="report-detail" style={{ ...label, display: 'block', marginTop: 14 }}>
          자세한 설명{requiresDetail ? ' (필수)' : ' (선택)'}
        </label>
        <textarea
          id="report-detail"
          value={detail}
          onChange={e => setDetail(e.target.value)}
          placeholder={requiresDetail ? '어떤 문제인지 알려 주세요.' : '자세한 상황을 알려 주시면 검토에 도움이 돼요.'}
          rows={3}
          maxLength={500}
          aria-required={requiresDetail}
          style={{
            width: '100%', padding: '12px', borderRadius: 12, border: 'none',
            background: COLORS.fill, color: COLORS.text, fontSize: 16, resize: 'none',
            boxSizing: 'border-box', fontFamily: 'inherit', lineHeight: 1.5,
          }}
        />

        <div style={{ marginTop: 12 }}>
          {evidenceUrl ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src={evidenceUrl} alt="첨부한 스크린샷" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, border: `1px solid ${COLORS.border}` }} />
              <button type="button" onClick={() => setEvidenceUrl('')} style={{
                minHeight: 44, padding: '0 8px', fontSize: 14, color: COLORS.dangerDark, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontFamily: 'inherit',
              }}>첨부 빼기</button>
            </div>
          ) : (
            <label style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44,
              padding: '0 14px', borderRadius: 10, fontSize: 14, fontWeight: 500,
              border: '1.5px dashed #D4D4D4', color: COLORS.textSecondary, boxSizing: 'border-box',
              cursor: uploading ? 'not-allowed' : 'pointer',
            }}>
              {uploading ? '올리는 중…' : '＋ 스크린샷 첨부 (선택)'}
              <input type="file" accept="image/*" onChange={handleFileChange} disabled={uploading} style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />
            </label>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
