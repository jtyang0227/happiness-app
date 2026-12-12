import React, { useRef, useState } from 'react';
import type { TicketNotice } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import { apiCall } from '../../api/typedApi';
import { apiErrorMessage } from '../../utils/errorMessage';

const CSS = `
  .npp { border: 1.5px dashed ${COLORS.border}; border-radius: 16px; padding: 16px; margin-bottom: 20px; background: ${COLORS.surface}; }
  .npp-ta { width: 100%; box-sizing: border-box; min-height: 76px; padding: 10px 12px; border-radius: 10px; border: 1px solid ${COLORS.border};
    font-size: 14px; font-family: inherit; color: ${COLORS.text}; resize: vertical; background: ${COLORS.surface}; }
  .npp-ta:focus { outline: none; border-color: ${COLORS.text}; }
  .npp-btn { height: 40px; padding: 0 16px; border-radius: 999px; border: none; background: ${COLORS.primary}; color: #fff;
    font-size: 14px; font-weight: 700; cursor: pointer; font-family: inherit; }
  .npp-btn:disabled { background: ${COLORS.border}; color: ${COLORS.textMuted}; cursor: not-allowed; }
  .npp-ghost { height: 40px; padding: 0 14px; border-radius: 999px; border: 1px solid ${COLORS.border}; background: ${COLORS.surface};
    color: ${COLORS.text}; font-size: 14px; font-weight: 600; cursor: pointer; font-family: inherit; }
  .npp-ghost:hover { background: ${COLORS.fill}; }
  .npp-btn:focus-visible, .npp-ghost:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
  @keyframes nppPulse { 0%,100% { opacity: .5 } 50% { opacity: 1 } }
  .npp-skel { height: 14px; border-radius: 6px; background: ${COLORS.fill}; animation: nppPulse 1.2s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) { .npp-skel { animation: none; } }
`;

function fmt(local: string) {
  if (!local) return '';
  const [d, t] = local.split('T');
  const [, m, day] = d.split('-');
  return `${Number(m)}월 ${Number(day)}일 ${t}`;
}

/**
 * 공연·전시 모임 만들기 — 예매 공지(링크·글·캡처)를 넣으면 읽어서 칸을 채운다(A안, DESIGN_PROMPT_ticket-helper-agent.md).
 * 읽은 값은 먼저 보여 주고 사람이 "이대로 채우기"를 눌러야 들어간다. 예매처 접속·자동 예매는 하지 않는다.
 */
export default function NoticePastePanel({ onApply }: { onApply: (n: TicketNotice) => void }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TicketNotice | null>(null);
  const [closed, setClosed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (closed) return null;
  const trimmed = text.trim();
  const isUrl = /^https?:\/\/\S+$/i.test(trimmed);
  const canRead = !loading && (!!file || isUrl || trimmed.length >= 10);

  const onPaste = (e: React.ClipboardEvent) => {
    const img = Array.from(e.clipboardData.files || []).find((f) => f.type.startsWith('image/'));
    if (img) { e.preventDefault(); setFile(img); }
  };

  const read = async () => {
    if (!canRead) return;
    setLoading(true); setError(''); setResult(null);
    const fd = new FormData();
    if (file) fd.append('image', file);
    if (isUrl) fd.append('url', trimmed);
    else if (trimmed) fd.append('text', trimmed);
    try {
      const res = await apiCall('POST /gatherings/ticket-notice', {
        body: fd, config: { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 },
      });
      setResult(res);
    } catch (e: any) {
      setError(apiErrorMessage(e, '공지를 읽지 못했어요. 잠시 후 다시 해 주세요.'));
    } finally {
      setLoading(false);
    }
  };

  const rows: [string, string][] = result ? ([
    ['제목', result.title], ['공연장', result.venue], ['공연 시작', fmt(result.startDateTime)], ['예매처', result.vendor],
  ] as [string, string][]).filter(([, v]) => v) : [];
  const empty = result && !rows.length && !result.phases.length;

  return (
    <div className="npp">
      <style>{CSS}</style>
      <div style={{ fontSize: 15, fontWeight: 700, color: COLORS.text }}>예매 공지를 붙여 넣으세요</div>
      <div style={{ fontSize: 13, color: COLORS.textSecondary, marginTop: 4, lineHeight: 1.5 }}>
        링크·공지 글·캡처 중 하나면 제목, 공연장, 일시, 예매 오픈 시각을 채워 드려요.
      </div>

      {!result && (
        <>
          <textarea className="npp-ta" style={{ marginTop: 12 }} value={text} onChange={(e) => setText(e.target.value)} onPaste={onPaste}
            aria-label="예매 공지 링크 또는 공지 글" placeholder={'예: https://ticket.melon.com/…\n또는 공지 글을 그대로 붙여 넣기'} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden
              onChange={(e) => { setFile(e.target.files?.[0] || null); e.target.value = ''; }} />
            <button type="button" className="npp-ghost" onClick={() => fileRef.current?.click()}>
              {file ? '사진 바꾸기' : '캡처·포스터 올리기'}
            </button>
            {file && (
              <span style={{ fontSize: 13, color: COLORS.textSecondary, display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>{file.name}</span>
                <button type="button" aria-label="사진 빼기" onClick={() => setFile(null)}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', color: COLORS.textMuted, fontSize: 14, padding: 2 }}>✕</button>
              </span>
            )}
            <button type="button" className="npp-btn" style={{ marginLeft: 'auto' }} disabled={!canRead} onClick={read}>
              {loading ? '읽는 중…' : '읽기'}
            </button>
          </div>
          {loading && <div style={{ display: 'grid', gap: 8, marginTop: 14 }} aria-hidden><div className="npp-skel" /><div className="npp-skel" style={{ width: '70%' }} /></div>}
          {error && <div role="alert" style={{ marginTop: 10, fontSize: 13, color: COLORS.dangerText }}>{error}</div>}
          <button type="button" onClick={() => setClosed(true)}
            style={{ marginTop: 10, border: 'none', background: 'none', padding: 2, fontSize: 13, color: COLORS.textMuted, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit' }}>
            직접 쓸게요
          </button>
        </>
      )}

      {result && (
        <div style={{ marginTop: 12 }} aria-live="polite">
          <div style={{ fontSize: 12, fontWeight: 700, color: COLORS.textSecondary, marginBottom: 8 }}>
            {result.source === 'AI' ? 'AI가 읽었어요 · 채우기 전에 확인해 주세요' : '공지에서 찾은 값이에요 · 확인해 주세요'}
          </div>
          {empty ? (
            <div style={{ fontSize: 14, color: COLORS.text }}>읽을 수 있는 내용을 찾지 못했어요.</div>
          ) : (
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: '72px 1fr', rowGap: 6, fontSize: 14 }}>
              {rows.map(([k, v]) => (
                <React.Fragment key={k}><dt style={{ color: COLORS.textMuted }}>{k}</dt><dd style={{ margin: 0, color: COLORS.text, fontWeight: 600, wordBreak: 'break-all' }}>{v}</dd></React.Fragment>
              ))}
              {result.phases.map((p, i) => (
                <React.Fragment key={`p${i}`}><dt style={{ color: COLORS.textMuted }}>{i === 0 ? '예매 오픈' : ''}</dt><dd style={{ margin: 0, color: COLORS.text }}>{p.name} · <b>{fmt(p.opensAt)}</b></dd></React.Fragment>
              ))}
            </dl>
          )}
          {result.warnings.length > 0 && (
            <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.5 }}>
              {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
            <button type="button" className="npp-ghost" onClick={() => setResult(null)}>다시 넣기</button>
            {!empty && <button type="button" className="npp-btn" onClick={() => { onApply(result); setClosed(true); }}>이대로 채우기</button>}
          </div>
        </div>
      )}
    </div>
  );
}
