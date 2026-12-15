// ⑤ 입력 오류 흔들기 — 오류가 난 칸(또는 그 묶음)을 한 번 좌우로 흔든다.
// 클래스를 뗐다 다시 붙여 같은 칸이 연달아 틀려도 매번 재생된다. 움직임 줄이기 설정이면 global.css가 애니메이션을 끈다.
export function shakeElement(el: Element | null | undefined) {
  if (!el) return;
  el.classList.remove('ui-shake');
  // 리플로를 일으켜 애니메이션을 처음부터 다시 시작
  void (el as HTMLElement).offsetWidth;
  el.classList.add('ui-shake');
  el.addEventListener('animationend', () => el.classList.remove('ui-shake'), { once: true });
}

// 폼에서 첫 오류 칸을 찾아 흔들고 포커스한다. id는 입력란 id(FormField htmlFor와 같은 값).
export function shakeField(id: string | null | undefined, { focus = true } = {}) {
  if (!id || typeof document === 'undefined') return;
  const input = document.getElementById(id);
  if (!input) return;
  shakeElement(input);
  if (focus && typeof (input as HTMLElement).focus === 'function') (input as HTMLElement).focus({ preventScroll: false });
}

// 제출 직후 오류가 그려진 다음 프레임에 첫 오류 칸을 찾아 흔들고 포커스한다.
// 1) aria-invalid="true"인 입력란 2) 없으면 첫 role="alert" 문구가 붙은 묶음(버튼 칩 같은 칸)
export function shakeFirstInvalid(root?: ParentNode | null) {
  if (typeof window === 'undefined') return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const scope: ParentNode = root || document;
    const input = scope.querySelector('[aria-invalid="true"]') as HTMLElement | null;
    if (input) {
      shakeElement(input);
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const alert = scope.querySelector('[role="alert"]') as HTMLElement | null;
    const box = alert?.parentElement || alert;
    if (box) {
      shakeElement(box);
      box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }));
}
