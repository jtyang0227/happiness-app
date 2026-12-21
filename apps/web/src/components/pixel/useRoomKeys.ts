import { useEffect, useRef } from 'react';
import type { RoomController } from './PixelRoom';
import type { WalkDir } from './galleryLogic';

/**
 * 전시장 걷기 키보드 — 관람 화면과 꾸미기의 '미리 걸어 보기'가 같이 쓴다.
 * 방향키·WASD를 누르고 있는 동안 계속 걷고, 두 방향을 같이 누르면 막힌 쪽 대신 다른 쪽으로 간다.
 * e.code로 읽는다 — 한글 입력 상태에서도 WASD·N·M이 먹는다.
 */
const DIR_CODE: Record<string, WalkDir> = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

const typing = (el: EventTarget | null) => {
  const tag = (el as HTMLElement | null)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!(el as HTMLElement | null)?.isContentEditable;
};

export function useRoomKeys(
  controllerRef: React.MutableRefObject<RoomController | null>,
  enabled: boolean,
  /** 걷기·확대가 아닌 키(Enter, N, M, Escape …)를 e.code로 넘긴다. 처리했으면 true */
  onOther?: (code: string, e: KeyboardEvent) => boolean | void,
) {
  const other = useRef(onOther);
  other.current = onOther;

  useEffect(() => {
    if (!enabled) return undefined;
    /** 누르고 있는 방향키 — 마지막에 누른 것이 주 방향 */
    let stack: string[] = [];
    const apply = () => {
      const ctl = controllerRef.current;
      if (!ctl) return;
      const main = stack.length ? DIR_CODE[stack[stack.length - 1]] : null;
      if (!main) { ctl.hold(null); return; }
      // 보조 방향 = 같이 누른 키 중 주 방향과 축이 다른 가장 최근 것
      let alt: WalkDir | null = null;
      for (let i = stack.length - 2; i >= 0; i -= 1) {
        const d = DIR_CODE[stack[i]];
        if ((d[0] !== 0) !== (main[0] !== 0)) { alt = d; break; }
      }
      ctl.hold(main, alt);
    };
    const release = () => {
      if (!stack.length) return;
      stack = [];
      controllerRef.current?.hold(null);
    };

    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (DIR_CODE[e.code]) {
        e.preventDefault(); // 방향키로 페이지가 스크롤되지 않게
        if (e.repeat || stack.includes(e.code)) return;
        stack.push(e.code);
        apply();
        return;
      }
      if (e.code === 'Equal' || e.code === 'NumpadAdd') { e.preventDefault(); controllerRef.current?.zoomBy(1); return; }
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') { e.preventDefault(); controllerRef.current?.zoomBy(-1); return; }
      if (e.repeat) return;
      if (other.current?.(e.code, e)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (!stack.includes(e.code)) return;
      stack = stack.filter((c) => c !== e.code);
      apply();
    };
    const hidden = () => { if (document.hidden) release(); };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      release();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [controllerRef, enabled]);
}
