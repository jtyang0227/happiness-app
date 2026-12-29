import { flushSync } from 'react-dom';

let busy = false;

/**
 * 두 화면에 같이 있는 사진 벽이 자리와 크기를 옮기며 이어지게 바꾼다(브라우저의 View Transitions).
 * 모르는 브라우저와 움직임 줄이기에서는 바로 바뀐다. 이어지는 동안 다시 부른 것은 버린다(휠을 계속 굴릴 때).
 */
export function morph(change: () => void) {
  if (busy) return;
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  busy = true;
  const done = () => { busy = false; };
  const t = document.startViewTransition(() => flushSync(change));
  t.ready.catch(() => {});
  t.finished.then(done, done);
}
