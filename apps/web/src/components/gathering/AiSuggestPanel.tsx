import React, { useState } from 'react';
import type { GatheringSuggestion } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import { apiCall } from '../../api/typedApi';
import { apiErrorMessage } from '../../utils/errorMessage';

/** 채울 칸 — 폼 상태 키와 같다 */
export type SuggestFields = Pick<GatheringSuggestion, 'description' | 'detailDescription' | 'shootTheme' | 'preparationNote' | 'hashtags'>;
const KEYS: (keyof SuggestFields)[] = ['description', 'detailDescription', 'shootTheme', 'preparationNote', 'hashtags'];

/** 이미 쓴 값이 있고 추천이 그 칸을 바꾸면 true (빈 추천 값은 건드리지 않으므로 제외) */
export function wouldOverwrite(current: SuggestFields, s: GatheringSuggestion) {
  return KEYS.some((k) => s[k] && current[k].trim() && current[k].trim() !== s[k]);
}
/** 추천을 덮어쓴 새 값 — 추천이 빈 칸은 그대로 */
export function applySuggestion(current: SuggestFields, s: GatheringSuggestion): SuggestFields {
  const next = { ...current };
  for (const k of KEYS) if (s[k]) next[k] = s[k];
  return next;
}

const CSS = `
  .ais-btn { height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid ${COLORS.text}; background: ${COLORS.surface};
    color: ${COLORS.text}; font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit; }
  .ais-btn:disabled { border-color: ${COLORS.border}; color: ${COLORS.textHint}; cursor: not-allowed; }
  .ais-btn:not(:disabled):hover { background: ${COLORS.fill}; }
  .ais-card { width: 100%; text-align: left; padding: 12px 14px; border-radius: 12px; border: 1px solid ${COLORS.border};
    background: ${COLORS.surface}; cursor: pointer; font-family: inherit; color: ${COLORS.text}; transition: border-color .15s, background .15s; }
  .ais-card:hover { background: ${COLORS.fill}; }
  .ais-card[aria-pressed="true"] { border-color: ${COLORS.text}; }
  .ais-btn:focus-visible, .ais-card:focus-visible, .ais-link:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
  .ais-link { background: none; border: none; padding: 4px 2px; font-size: 13px; font-weight: 600; color: ${COLORS.textSecondary};
    cursor: pointer; text-decoration: underline; font-family: inherit; }
  @keyframes aisPulse { 0%,100% { opacity: .5 } 50% { opacity: 1 } }
  .ais-skel { height: 62px; border-radius: 12px; background: ${COLORS.fill}; animation: aisPulse 1.2s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) { .ais-skel { animation: none; } }
`;

/** 모임 만들기 — 제목으로 AI 추천 3안, 고르면 소개·상세·테마·준비물·해시태그를 채운다. DESIGN_PROMPT_gathering-ai-suggest.md */
export default function AiSuggestPanel({ title, category, current, onApply }: {
  title: string; category: 'OUTING' | 'PERFORMANCE'; current: SuggestFields; onApply: (next: SuggestFields) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [list, setList] = useState<GatheringSuggestion[] | null>(null);
  const [sample, setSample] = useState(false);
  const [asked, setAsked] = useState('');           // 추천을 받은 제목 — 제목이 바뀌면 다시 받을 수 있게
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [undo, setUndo] = useState<SuggestFields | null>(null);

  const t = title.trim();
  const canAsk = t.length >= 2 && !loading;

  const fetchSuggestions = async () => {
    if (!canAsk) return;
    setLoading(true); setError(''); setConfirmIdx(null); setPicked(null);
    try {
      const res = await apiCall('POST /gatherings/ai-suggest', { body: { title: t, category } });
      setList(res.suggestions); setSample(res.source === 'SAMPLE'); setAsked(t);
    } catch (e: any) {
      setError(e?.response?.status === 404 ? 'AI 추천을 준비하고 있어요. 조금 뒤에 다시 눌러 주세요.' : apiErrorMessage(e, 'AI 추천을 불러오지 못했어요. 잠시 후 다시 눌러 주세요.'));
    } finally { setLoading(false); }
  };

  const apply = (i: number) => {
    const s = list![i];
    setUndo(current); onApply(applySuggestion(current, s)); setPicked(i); setConfirmIdx(null);
  };
  const choose = (i: number) => {
    if (picked === i) return;
    if (wouldOverwrite(current, list![i])) setConfirmIdx(i); else apply(i);
  };

  const stale = list && asked !== t;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <style>{CSS}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="ais-btn" disabled={!canAsk} onClick={fetchSuggestions} aria-busy={loading || undefined}>
          {loading ? '추천 받는 중…' : list && !stale ? '✦ 다른 추천 받기' : '✦ AI로 내용 채우기'}
        </button>
        {t.length < 2 && <span style={{ fontSize: 12, color: COLORS.textMuted }}>제목을 쓰면 소개·준비물을 추천해 드려요</span>}
        {undo && picked != null && (
          <span style={{ fontSize: 12, color: COLORS.textSecondary }}>
            채웠어요 · <button type="button" className="ais-link" onClick={() => { onApply(undo); setUndo(null); setPicked(null); }}>되돌리기</button>
          </span>
        )}
      </div>
      {error && <span role="alert" style={{ fontSize: 12, color: COLORS.dangerText }}>{error}</span>}
      {loading && <div aria-hidden style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><div className="ais-skel" /><div className="ais-skel" /><div className="ais-skel" /></div>}
      {!loading && list && list.length > 0 && (
        <div role="group" aria-label="AI 추천 내용" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sample && <span style={{ fontSize: 12, color: COLORS.textMuted }}>지금은 AI를 쓸 수 없어 기본 문구를 보여 드려요.</span>}
          {list.map((s, i) => (
            <div key={i}>
              <button type="button" className="ais-card" aria-pressed={picked === i} onClick={() => choose(i)}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 3 }}>{picked === i ? '✓ ' : ''}{s.label}</span>
                <span style={{ display: 'block', fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.45 }}>{s.description}</span>
                <span style={{ display: 'block', fontSize: 11, color: COLORS.textMuted, marginTop: 4 }}>
                  {[s.detailDescription && '상세', s.shootTheme && '테마', s.preparationNote && '준비물', s.hashtags && '태그'].filter(Boolean).join('·')}까지 채워요
                </span>
              </button>
              {confirmIdx === i && (
                <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 4px', fontSize: 13, color: COLORS.text }}>
                  쓴 내용을 바꿀까요?
                  <button type="button" className="ais-btn" style={{ height: 32 }} onClick={() => apply(i)}>바꾸기</button>
                  <button type="button" className="ais-link" onClick={() => setConfirmIdx(null)}>취소</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
