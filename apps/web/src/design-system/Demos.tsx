'use client';

import { useState, type ReactNode } from 'react';
import BottomSheet from '../components/common/BottomSheet';
import Button from '../components/common/Button';
import ConfirmHost from '../components/common/ConfirmHost';
import CountUp from '../components/common/CountUp';
import DotEmptyState from '../components/common/DotEmptyState';
import { FormField, Input, Textarea } from '../components/common/Input';
import SegmentedControl from '../components/common/SegmentedControl';
import { SkeletonListRows } from '../components/common/Skeleton';
import Stepper from '../components/common/Stepper';
import SuccessCheck from '../components/common/SuccessCheck';
import Toaster from '../components/common/Toaster';
import { COLORS } from '../constants/colors';
import { confirmDialog } from '../utils/confirm';
import { shakeField } from '../utils/shake';
import { toast } from '../utils/toast';

/** /design-system의 만져 볼 수 있는 견본. 여기서 모양을 새로 만들지 않고 공통 컴포넌트를 그대로 쓴다 */

function Line({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 16 }}>{children}</div>;
}

export function ButtonDemo() {
  return (
    <>
      <Line>
        <Button>예약하기</Button>
        <Button variant="secondary">문의하기</Button>
        <Button variant="ghost">나중에</Button>
        <Button variant="danger">삭제</Button>
      </Line>
      <Line>
        <Button size="sm">작게 32</Button>
        <Button size="md">보통 40</Button>
        <Button size="lg">크게 48</Button>
      </Line>
      <Line>
        <Button loading>저장 중</Button>
        <Button disabled>누를 수 없음</Button>
      </Line>
    </>
  );
}

export function InputDemo() {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const check = () => {
    setError(name.trim() ? '' : '이름을 적어 주세요');
    if (!name.trim()) shakeField('ds-name');
  };
  return (
    <div style={{ maxWidth: 360 }}>
      <FormField id="ds-name" label="이름" required error={error} helperText="포트폴리오에 보이는 이름이에요">
        <Input id="ds-name" value={name} error={error} helperText="포트폴리오에 보이는 이름이에요" onChange={(e) => setName(e.target.value)} />
      </FormField>
      <FormField id="ds-memo" label="메모">
        <Textarea id="ds-memo" placeholder="남길 말을 적어 주세요" />
      </FormField>
      <Button variant="secondary" onClick={check}>비워 두고 확인해 보기</Button>
    </div>
  );
}

export function ChoiceDemo() {
  const [view, setView] = useState('list');
  const [people, setPeople] = useState('4');
  return (
    <div style={{ maxWidth: 360 }}>
      <SegmentedControl ariaLabel="보기 방식" value={view} onChange={setView} style={{ marginBottom: 20 }}
        options={[{ value: 'list', label: '목록' }, { value: 'week', label: '주' }, { value: 'month', label: '달' }]} />
      <Stepper ariaLabel="인원" value={people} onChange={setPeople} min={1} max={20} unit="명" />
    </div>
  );
}

export function FeedbackDemo() {
  const [open, setOpen] = useState(false);
  const remove = async () => {
    if (await confirmDialog({ title: '이 보드를 삭제할까요?', message: '담아 둔 사진은 지워지지 않아요.', confirmLabel: '삭제', danger: true })) {
      toast('보드를 삭제했어요');
    }
  };
  return (
    <>
      <Line>
        <Button variant="secondary" onClick={() => toast('보드에 담았어요', { action: { label: '되돌리기', onClick: () => toast('되돌렸어요', { kind: 'info' }) } })}>알림 띄우기</Button>
        <Button variant="secondary" onClick={remove}>확인 묻기</Button>
        <Button variant="secondary" onClick={() => setOpen(true)}>시트 열기</Button>
      </Line>
      {open && (
        <BottomSheet title="보드에 담기" onClose={() => setOpen(false)}>
          <p style={{ color: COLORS.textSecondary, lineHeight: 1.7, margin: 0, padding: '8px 20px 24px' }}>휴대폰에서는 손잡이를 끌어내려 닫습니다. Esc 키로 닫으면 누른 버튼으로 초점이 돌아갑니다.</p>
        </BottomSheet>
      )}
      <Toaster />
      <ConfirmHost />
    </>
  );
}

export function StateDemo() {
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <SkeletonListRows count={2} height={64} />
      <DotEmptyState theme="light" icon="✦" title="아직 올린 사진이 없어요" description="첫 사진을 올리면 여기에 보여요" style={{ border: `1px solid ${COLORS.border}`, borderRadius: 14 }} />
      <SuccessCheck title="예약을 보냈어요">작가가 확인하면 알려 드릴게요.</SuccessCheck>
    </div>
  );
}

export function MotionDemo() {
  const [value, setValue] = useState(1280);
  return (
    <Line>
      <CountUp value={value} style={{ fontSize: 28, fontWeight: 700, minWidth: 96, fontVariantNumeric: 'tabular-nums' }} />
      <Button variant="secondary" onClick={() => setValue((v) => v + 320)}>숫자 올리기</Button>
    </Line>
  );
}
