/**
 * 확인창 저장소 — 브라우저 기본 `window.confirm` 대신 하단 시트(PC는 가운데 창)로 묻는다.
 * `if (!(await confirmDialog({ title: '삭제할까요?', danger: true }))) return;`
 * 화면에는 App의 `<ConfirmHost/>` 하나. 여러 개가 겹치면 차례로 하나씩 보여 준다.
 * DESIGN_PROMPTS/design/DESIGN_PROMPT_bottom-sheet-toast.md (2차)
 */
export interface ConfirmOptions {
  title: string;
  message?: string;
  /** 실행 버튼 글자(기본 "확인") */
  confirmLabel?: string;
  /** 취소 버튼 글자(기본 "취소") */
  cancelLabel?: string;
  /** 되돌릴 수 없는 일 — 실행 버튼을 빨강으로 */
  danger?: boolean;
}

export interface ConfirmRequest extends ConfirmOptions {
  id: number;
}

interface Pending { req: ConfirmRequest; resolve: (ok: boolean) => void }

let queue: Pending[] = [];
let nextId = 1;
const listeners = new Set<(current: ConfirmRequest | null) => void>();

function current(): ConfirmRequest | null { return queue[0]?.req ?? null; }
function emit() { const c = current(); listeners.forEach(fn => fn(c)); }

/** 문자열만 주면 첫 줄은 제목, 나머지는 본문 */
export function toConfirmOptions(opts: ConfirmOptions | string): ConfirmOptions {
  if (typeof opts !== 'string') return opts;
  const i = opts.indexOf('\n');
  return i < 0 ? { title: opts } : { title: opts.slice(0, i), message: opts.slice(i + 1).trim() || undefined };
}

export function confirmDialog(opts: ConfirmOptions | string): Promise<boolean> {
  const options = toConfirmOptions(opts);
  return new Promise<boolean>((resolve) => {
    queue = [...queue, { req: { ...options, id: nextId++ }, resolve }];
    if (queue.length === 1) emit();
  });
}

/** 확인창의 답 — 같은 id에 두 번 답하면 두 번째는 무시한다 */
export function resolveConfirm(id: number, ok: boolean) {
  const head = queue[0];
  if (!head || head.req.id !== id) return;
  queue = queue.slice(1);
  head.resolve(ok);
  emit();
}

export function subscribeConfirm(fn: (current: ConfirmRequest | null) => void): () => void {
  listeners.add(fn);
  fn(current());
  return () => { listeners.delete(fn); };
}

/** 테스트용 */
export function resetConfirm() {
  queue.forEach(p => p.resolve(false));
  queue = [];
  nextId = 1;
  emit();
}
