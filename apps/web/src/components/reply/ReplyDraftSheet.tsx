import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReplyDraft, ReplyDraftKind } from '@happiness/api-contract';
import { COLORS } from '../../constants/colors';
import BottomSheet from '../common/BottomSheet';
import Button from '../common/Button';
import SegmentedControl from '../common/SegmentedControl';
import { SkeletonListRows } from '../common/Skeleton';
import { confirmDialog } from '../../utils/confirm';
import { apiErrorMessage } from '../../utils/errorMessage';
import { findBlanks, mailtoHref, nextBlank } from '../../utils/replyDraft';
import { toast } from '../../utils/toast';

/**
 * 핀 답장 창 — 문의함과 예약 관리가 같이 쓴다. 핀은 초안만 쓰고, 고치고 보내는 건 회원.
 * DESIGN_PROMPTS/design/DESIGN_PROMPT_reply-draft.md
 */
export default function ReplyDraftSheet({ name, load, fallback, onSent, onClose }: {
  /** 받는 사람 이름 */
  name: string;
  load: (kind?: ReplyDraftKind) => Promise<ReplyDraft>;
  /** 초안을 못 불러왔을 때 이어서 쓸 기본 문구 */
  fallback?: { to: string; subject: string; body: string };
  /** 메일 앱을 열었을 때 */
  onSent?: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ReplyDraft | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const area = useRef<HTMLTextAreaElement>(null);
  const areaId = useId();
  // 답장 종류를 빠르게 바꾸면 늦게 온 앞 응답은 버린다
  const seq = useRef(0);
  const loader = useRef(load);
  loader.current = load;

  const fetchDraft = useCallback(async (kind?: ReplyDraftKind) => {
    const mine = ++seq.current;
    setLoading(true);
    setError('');
    try {
      const next = await loader.current(kind);
      if (mine !== seq.current) return;
      setDraft(next);
      setBody(next.body);
    } catch (e) {
      if (mine === seq.current) setError(apiErrorMessage(e, '초안을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDraft();
    return () => { seq.current += 1; };
  }, [fetchDraft]);

  const changeKind = async (kind: ReplyDraftKind) => {
    if (kind === draft?.kind) return;
    if (draft && body !== draft.body
      && !(await confirmDialog({ title: '다른 답장으로 바꿀까요?', message: '지금 고친 내용은 사라져요.', confirmLabel: '바꾸기' }))) return;
    fetchDraft(kind);
  };

  const applyFallback = () => {
    setDraft({ ...fallback!, facts: [], kind: null, kinds: [] });
    setBody(fallback!.body);
    setError('');
  };

  const goToBlank = () => {
    const el = area.current;
    if (!el) return;
    const blank = nextBlank(body, el.selectionEnd ?? 0);
    if (!blank) return;
    el.focus();
    el.setSelectionRange(blank[0], blank[1]);
    // 고른 칸이 입력란 밖에 있으면 보이는 곳으로
    el.scrollTop = Math.max(0, (el.scrollHeight * blank[0]) / Math.max(1, body.length) - el.clientHeight / 2);
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(body);
      return true;
    } catch {
      return false;
    }
  };

  const copy = async () => {
    if (await copyText()) { toast('답장을 복사했어요'); return; }
    area.current?.focus();
    area.current?.select();
    toast('복사하지 못했어요. 글을 골라 두었으니 직접 복사해 주세요.', { kind: 'error' });
  };

  const send = async () => {
    if (blanks > 0 && !(await confirmDialog({
      title: `아직 채우지 않은 곳이 ${blanks}곳 있어요`, message: '대괄호로 적힌 칸이 그대로 보내져요.', confirmLabel: '그대로 보내기',
    }))) return;
    // 긴 글을 못 받는 메일 앱이 있어 내용도 복사해 둔다
    const copied = await copyText();
    window.location.href = mailtoHref(draft!.to!, draft!.subject, body);
    onSent?.();
    if (copied) toast('메일 앱을 열었어요. 내용이 비어 있으면 붙여 넣어 주세요.', { duration: 7000 });
  };

  const blanks = findBlanks(body).length;
  const ready = Boolean(draft) && !loading && !error;

  return (
    <BottomSheet
      title={`${name}님에게 답장`}
      onClose={onClose}
      maxWidth={560}
      footer={ready && (
        <div style={{ padding: '12px 20px 16px', borderTop: `1px solid ${COLORS.border}` }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant={draft!.to ? 'secondary' : 'primary'} size="lg" onClick={copy} style={{ flex: 1 }}>복사</Button>
            {draft!.to && <Button size="lg" onClick={send} style={{ flex: 2 }}>메일 앱에서 보내기</Button>}
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 12, lineHeight: 1.5, color: COLORS.textSecondary, textAlign: 'center' }}>
            {draft!.to ? '핀이 대신 보내지 않아요.' : '손님이 메일 주소를 적지 않았어요. 복사해서 문자나 메신저로 보내 주세요.'}
          </p>
        </div>
      )}
    >
      <div style={{ padding: '4px 20px 20px' }}>
        {draft && draft.kinds.length > 1 && (
          <SegmentedControl
            ariaLabel="답장 종류"
            options={draft.kinds.map(k => ({ value: k.key, label: k.label }))}
            value={draft.kind!}
            onChange={changeKind}
            style={{ marginBottom: 16 }}
          />
        )}
        {loading && <div role="status" aria-label="핀이 답장을 쓰고 있어요"><SkeletonListRows count={3} height={72} /></div>}
        {!loading && error && (
          <div role="alert" style={{ padding: '24px 0', textAlign: 'center' }}>
            <p style={{ margin: '0 0 16px', fontSize: 14, lineHeight: 1.6, color: COLORS.text }}>{error}</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <Button variant="secondary" onClick={() => fetchDraft()}>다시 시도</Button>
              {fallback && <Button onClick={applyFallback}>기본 문구로 쓰기</Button>}
            </div>
          </div>
        )}
        {ready && (
          <>
            {draft!.facts.length > 0 && (
              <section aria-label="핀이 확인한 것" style={{ background: COLORS.fill, borderRadius: 12, padding: '14px 16px', marginBottom: 16 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700, color: COLORS.text }}>핀이 확인한 것</h3>
                <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 12, rowGap: 6, fontSize: 13, lineHeight: 1.55 }}>
                  {draft!.facts.map(f => (
                    <React.Fragment key={f.label}>
                      <dt style={{ color: COLORS.textSecondary, whiteSpace: 'nowrap' }}>{f.label}</dt>
                      <dd style={{ margin: 0, color: COLORS.text, overflowWrap: 'anywhere' }}>{f.text}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              </section>
            )}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 36, marginBottom: 4 }}>
              <label htmlFor={areaId} style={{ fontSize: 13, fontWeight: 700, color: COLORS.text }}>답장 초안</label>
              {blanks > 0 && (
                <button type="button" onClick={goToBlank} style={{
                  minHeight: 36, padding: '0 12px', borderRadius: 18, border: `1px solid ${COLORS.border}`,
                  background: COLORS.surface, color: COLORS.text, fontSize: 13, fontWeight: 600, cursor: 'pointer',
                }}>
                  직접 적을 곳 {blanks}곳
                </button>
              )}
            </div>
            <textarea
              id={areaId}
              ref={area}
              value={body}
              onChange={e => setBody(e.target.value)}
              rows={13}
              style={{
                display: 'block', width: '100%', boxSizing: 'border-box', padding: '14px 16px', borderRadius: 12,
                border: `1px solid ${COLORS.border}`, background: COLORS.surface, color: COLORS.text,
                fontSize: 15, lineHeight: 1.65, fontFamily: 'inherit', resize: 'vertical',
              }}
            />
          </>
        )}
      </div>
    </BottomSheet>
  );
}
