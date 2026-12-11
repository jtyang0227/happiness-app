import React, { useEffect, useRef, useState } from 'react';
import { COLORS } from '../../constants/colors';
import BottomSheet from './BottomSheet';
import { ConfirmRequest, resolveConfirm, subscribeConfirm } from '../../utils/confirm';

/**
 * `confirmDialog()`가 띄우는 확인창. App에 하나만 둔다.
 * 휴대폰은 하단 시트(버튼 세로, 실행이 위), PC는 가운데 창(버튼 오른쪽, 취소 · 실행).
 * 끌어내리기·배경·Esc는 취소. 처음 포커스는 취소 — 엔터를 잘못 눌러도 지워지지 않게.
 * 빨간 실행 버튼은 dangerDark(#D03040) — 흰 글자 대비 5:1(danger #F04452는 3.7:1이라 AA 미달).
 */
function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 767px)').matches));
  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 767px)');
    if (!mq) return undefined;
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

function ConfirmSheet({ req }: { req: ConfirmRequest }) {
  const phone = useIsPhone();
  const closeRef = useRef<(() => void) | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const answer = useRef(false);
  const messageId = `confirm-msg-${req.id}`;

  const choose = (ok: boolean) => {
    answer.current = ok;
    closeRef.current?.();
  };

  const base: React.CSSProperties = {
    height: phone ? 52 : 44, padding: '0 20px', border: 'none', borderRadius: 999,
    fontFamily: 'inherit', fontSize: phone ? 16 : 15, fontWeight: 600, cursor: 'pointer',
    flex: phone ? 'none' : '0 0 auto', width: phone ? '100%' : 'auto',
  };
  const confirmBtn = (
    <button type="button" onClick={() => choose(true)} style={{
      ...base, background: req.danger ? COLORS.dangerDark : COLORS.primary, color: COLORS.surface,
    }}>{req.confirmLabel || '확인'}</button>
  );
  const cancelBtn = (
    <button ref={cancelRef} type="button" onClick={() => choose(false)} style={{
      ...base, background: COLORS.fill, color: COLORS.text,
    }}>{req.cancelLabel || '취소'}</button>
  );

  return (
    <BottomSheet
      title={req.title}
      onClose={() => resolveConfirm(req.id, answer.current)}
      closeRef={closeRef}
      hideClose
      initialFocusRef={cancelRef}
      role="alertdialog"
      describedBy={req.message ? messageId : undefined}
      maxWidth={400}
      footer={(
        <div style={{
          display: 'flex', flexDirection: phone ? 'column' : 'row', justifyContent: 'flex-end', gap: 8,
          padding: phone ? '16px 20px 20px' : '20px 24px 24px',
        }}>
          {phone ? <>{confirmBtn}{cancelBtn}</> : <>{cancelBtn}{confirmBtn}</>}
        </div>
      )}
    >
      {req.message ? (
        <p id={messageId} style={{
          margin: 0, padding: phone ? '4px 20px 0' : '4px 24px 0',
          fontSize: phone ? 15 : 14, lineHeight: 1.6, color: COLORS.textSecondary, whiteSpace: 'pre-line',
        }}>{req.message}</p>
      ) : <span />}
    </BottomSheet>
  );
}

export default function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  useEffect(() => subscribeConfirm(setReq), []);
  // key로 확인창마다 새로 마운트 — 차례로 뜰 때 등장 애니메이션·포커스를 다시
  return req ? <ConfirmSheet key={req.id} req={req} /> : null;
}
