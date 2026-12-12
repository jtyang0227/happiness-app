import React, { useEffect, useState } from 'react';
import type { HelperShareKind, HelperShareResult } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import gatheringApi from '../../services/gatheringApi';
import BottomSheet from '../common/BottomSheet';
import { toast } from '../../utils/toast';
import { apiErrorMessage } from '../../utils/errorMessage';

/**
 * 해피 문구 — 카톡 단톡방·메일에 붙여 넣을 안내 문구. 어떤 문구가 지금 맞는지·사실은 서버 규칙,
 * "해피가 다듬기"를 눌렀을 때만 AI가 같은 사실로 문장을 다듬는다. 보내는 일은 사람이 직접(복사·공유·메일 앱).
 */
const errMsg = (e: any, fallback: string) => apiErrorMessage(e, fallback);

export default function HelperShareSheet({ gatheringId, onClose }: { gatheringId: number; onClose: () => void }) {
  const [data, setData] = useState<HelperShareResult | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'load' | 'polish' | null>('load');
  const [error, setError] = useState('');

  async function load(kind?: HelperShareKind, polish = false) {
    setBusy(polish ? 'polish' : 'load'); setError('');
    try {
      const r = await gatheringApi.getHelperShare(gatheringId, { kind, polish });
      setData(r); setText(r.text);
      if (polish && r.source !== 'AI') toast('지금은 다듬지 못해서 기본 문구를 그대로 보여 드려요.', { kind: 'info' });
    } catch (e) {
      setError(errMsg(e, '문구를 만들지 못했어요. 잠시 후 다시 열어 주세요.'));
    } finally { setBusy(null); }
  }
  useEffect(() => { load(); }, [gatheringId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function copy() {
    try { await navigator.clipboard.writeText(text); toast('복사했어요. 단톡방에 붙여 넣어 주세요.', { kind: 'success' }); }
    catch { toast('복사하지 못했어요. 글을 길게 눌러 복사해 주세요.', { kind: 'error' }); }
  }
  async function share() {
    try { await navigator.share({ title: data?.subject, text }); } catch { /* 닫음 */ }
  }
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const mailHref = data ? `mailto:?subject=${encodeURIComponent(data.subject)}&body=${encodeURIComponent(text)}` : undefined;

  const btn: React.CSSProperties = {
    minHeight: 44, padding: '0 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
    fontSize: 14, fontWeight: 600, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  };
  const primary: React.CSSProperties = { ...btn, border: 'none', background: COLORS.primary, color: COLORS.surface, fontWeight: 700, flex: 1 };

  return (
    <BottomSheet title="카톡·메일로 보낼 문구" onClose={onClose} footer={data && (
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '12px 20px 16px', borderTop: `1px solid ${COLORS.border}` }}>
        <button type="button" onClick={copy} style={primary}>복사</button>
        {canShare && <button type="button" onClick={share} style={btn}>공유</button>}
        <a href={mailHref} style={btn}>메일</a>
      </div>
    )}>
      <div style={{ padding: '4px 20px 8px' }}>
      {data && data.kinds.length > 1 && (
        <div role="radiogroup" aria-label="문구 종류" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {data.kinds.map((k) => {
            const on = k.kind === data.kind;
            return (
              <button key={k.kind} type="button" role="radio" aria-checked={on} disabled={!!busy} onClick={() => !on && load(k.kind)}
                style={{ minHeight: 36, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer',
                  border: `1px solid ${on ? COLORS.text : COLORS.border}`, background: on ? COLORS.text : COLORS.surface, color: on ? COLORS.surface : COLORS.text }}>
                {k.label}
              </button>
            );
          })}
        </div>
      )}
      {error && <p role="alert" style={{ margin: '0 0 12px', fontSize: 13, color: COLORS.dangerDark }}>{error}</p>}
      {busy === 'load' && !data ? (
        <div aria-hidden="true" style={{ height: 180, borderRadius: 12, background: COLORS.fill }} />
      ) : data && (<>
        <label htmlFor={`share-text-${gatheringId}`} className="sr-only">보낼 문구</label>
        <textarea id={`share-text-${gatheringId}`} value={text} onChange={(e) => setText(e.target.value)} rows={9}
          style={{ width: '100%', boxSizing: 'border-box', padding: 12, borderRadius: 12, border: `1px solid ${COLORS.border}`, background: COLORS.fill,
            fontSize: 14, lineHeight: 1.6, color: COLORS.text, fontFamily: 'inherit', resize: 'vertical' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <span style={{ fontSize: 12, color: COLORS.textMuted }}>
            {data.source === 'AI' ? '해피가 같은 내용으로 다듬었어요 · 고쳐서 보내도 돼요' : '모임 정보로 만들었어요 · 고쳐서 보내도 돼요'}
          </span>
          {data.source !== 'AI' && (
            <button type="button" onClick={() => load(data.kind, true)} disabled={!!busy}
              style={{ ...btn, minHeight: 36, fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0, opacity: busy ? 0.5 : 1 }}>{busy === 'polish' ? '다듬는 중…' : '해피가 다듬기'}</button>
          )}
        </div>
        <p style={{ margin: '10px 0 0', fontSize: 12, color: COLORS.textMuted }}>참여자 이름·연락처는 넣지 않아요. 보내는 건 직접 해 주세요.</p>
      </>)}
      </div>
    </BottomSheet>
  );
}
