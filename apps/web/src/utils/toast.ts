/**
 * 가벼운 알림 저장소 — sonner(MIT)의 `toast()` 호출 방식만 참고해 직접 구현.
 * 어디서든 `toast('담았어요', { action: { label: '되돌리기', onClick } })`, 화면에는 `<Toaster/>` 하나.
 * DESIGN_PROMPTS/design/DESIGN_PROMPT_bottom-sheet-toast.md
 */
export type ToastKind = 'success' | 'error' | 'info';
export interface ToastAction { label: string; onClick: () => void }
export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
  action?: ToastAction;
  duration: number;
}

export const MAX_TOASTS = 3;
export const DEFAULT_DURATION = 4000;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<(list: ToastItem[]) => void>();

function emit() { listeners.forEach(fn => fn(items)); }

export function toast(message: string, opts: { kind?: ToastKind; action?: ToastAction; duration?: number } = {}): number {
  const id = nextId++;
  const item: ToastItem = { id, message, kind: opts.kind ?? 'success', action: opts.action, duration: opts.duration ?? DEFAULT_DURATION };
  // 새 알림이 맨 앞, 넘치면 가장 오래된 것부터 뺀다
  items = [item, ...items].slice(0, MAX_TOASTS);
  emit();
  return id;
}

export function dismissToast(id: number) {
  const before = items.length;
  items = items.filter(t => t.id !== id);
  if (items.length !== before) emit();
}

export function subscribeToasts(fn: (list: ToastItem[]) => void): () => void {
  listeners.add(fn);
  fn(items);
  return () => { listeners.delete(fn); };
}

/** 테스트용 */
export function resetToasts() { items = []; nextId = 1; emit(); }

/** 시트를 끌어내렸을 때 닫을지 — 일정 거리 이상이거나 빠르게 튕겼을 때(px, px/ms) */
export function shouldDismissSheet(dragY: number, velocity: number, height: number): boolean {
  if (dragY <= 0) return false;
  return dragY > Math.min(120, height * 0.3) || velocity > 0.5;
}
