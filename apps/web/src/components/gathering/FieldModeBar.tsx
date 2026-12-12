import React, { useState } from 'react';
import { COLORS } from '../../constants/colors';
import Button from '../common/Button';
import gatheringApi from '../../services/gatheringApi';
import { confirmDialog, ConfirmOptions } from '../../utils/confirm';
import { apiErrorMessage } from '../../utils/errorMessage';

/** SNAPDAY 현장 모드 — 진행 중 안내 + 만든 사람·관리자의 출사 시작/종료(이중 확인) */
export default function FieldModeBar({ gathering, canManage, onChanged }: { gathering: any; canManage: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const st = gathering.status;
  const startable = ['RECRUITING', 'RECRUITMENT_CLOSED', 'SCHEDULED'].includes(st);
  // 공연·전시 모임에 '출사'라고 쓰면 어색하다 — 종류에 맞는 말로
  const perf = gathering.category === 'PERFORMANCE';
  const word = perf ? '모임' : '출사';
  const wordObj = perf ? '모임을' : '출사를';

  const act = async (fn: () => Promise<any>, ask: ConfirmOptions) => {
    if (!(await confirmDialog(ask))) return;
    setBusy(true); setError('');
    try { await fn(); onChanged(); } catch (e: any) { setError(apiErrorMessage(e, '처리하지 못했어요.')); } finally { setBusy(false); }
  };

  if (st === 'ONGOING') {
    return (
      <section aria-live="polite" style={{ ...box, borderColor: COLORS.dangerTonal }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: COLORS.text }}>
              <span aria-hidden style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 999, background: COLORS.danger, marginRight: 8, animation: 'pulse 1.6s ease-in-out infinite' }} />
              {word} 진행 중
            </div>
            <div style={{ fontSize: 13, color: COLORS.textSecondary, marginTop: 2 }}>현장 사진과 글을 아래 피드에 올려 주세요. 스토리도 만들 수 있어요.</div>
          </div>
          {canManage && <Button variant="danger" size="sm" loading={busy} onClick={() => act(() => gatheringApi.endOuting(gathering.id), { title: `${wordObj} 종료할까요?`, message: '피드 작성이 닫히고 앨범·베스트 포토 투표가 열립니다.', confirmLabel: `${word} 종료`, danger: true })}>{word} 종료</Button>}
        </div>
        {error && <div role="alert" style={{ marginTop: 8, fontSize: 13, color: COLORS.dangerText }}>{error}</div>}
      </section>
    );
  }
  if (startable && canManage) {
    return (
      <section style={box}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 14, color: COLORS.textSecondary }}>{perf ? '공연·전시 당일' : '출사 당일'}이 되면 시작해 주세요. 참여자에게 알림이 가고 현장 피드가 열려요.</div>
          <Button size="sm" loading={busy} onClick={() => act(() => gatheringApi.startOuting(gathering.id), { title: `'${gathering.title}' ${wordObj} 시작할까요?`, message: st === 'RECRUITING' ? '모집도 함께 마감됩니다.' : undefined, confirmLabel: `${word} 시작` })}>🎬 {word} 시작</Button>
        </div>
        {error && <div role="alert" style={{ marginTop: 8, fontSize: 13, color: COLORS.dangerText }}>{error}</div>}
      </section>
    );
  }
  return null;
}

const box: React.CSSProperties = { background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: '16px 20px', marginBottom: 20 };
