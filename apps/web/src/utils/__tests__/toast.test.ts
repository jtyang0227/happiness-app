import { toast, dismissToast, subscribeToasts, resetToasts, shouldDismissSheet, MAX_TOASTS } from '../toast';

beforeEach(() => resetToasts());

test('새 알림이 맨 앞, 최대 3개', () => {
  let seen: any[] = [];
  const off = subscribeToasts(l => { seen = l; });
  for (let i = 1; i <= 5; i++) toast(`알림 ${i}`);
  expect(seen).toHaveLength(MAX_TOASTS);
  expect(seen[0].message).toBe('알림 5');
  expect(seen[2].message).toBe('알림 3');
  off();
});

test('닫기와 되돌리기 버튼', () => {
  let seen: any[] = [];
  subscribeToasts(l => { seen = l; });
  const onClick = vi.fn();
  const id = toast('담았어요', { action: { label: '되돌리기', onClick } });
  expect(seen[0].action.label).toBe('되돌리기');
  expect(seen[0].kind).toBe('success');
  dismissToast(id);
  expect(seen).toHaveLength(0);
});

test('시트 끌어내리기 판정', () => {
  expect(shouldDismissSheet(-20, 2, 500)).toBe(false);   // 위로 끌면 안 닫힘
  expect(shouldDismissSheet(40, 0.1, 500)).toBe(false);  // 조금만
  expect(shouldDismissSheet(130, 0.1, 500)).toBe(true);  // 충분히
  expect(shouldDismissSheet(60, 0.1, 160)).toBe(true);   // 낮은 시트는 30%
  expect(shouldDismissSheet(30, 0.9, 500)).toBe(true);   // 빠르게 튕김
});
