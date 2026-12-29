import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { COLORS } from '../../constants/colors';

// 벽이 켜지기 전(엔진을 받는 몇 초)과 엔진을 쓰지 못하는 기기에서 손을 따라다니는 불빛.
// 둘레가 어두워지고 손이 있는 곳만 밝다. 손을 멈추면 어둠이 걷히고 사진만 남는다.

export interface Torch {
  /** 벽 안의 자리(px)와 벽 크기. held = 누르고 있는 동안은 불빛이 커진다 */
  shine: (x: number, y: number, w: number, h: number, held: boolean) => void;
  out: () => void;
}

const SIZE = 512; // 불빛 그림은 한 번만 작게 그려 늘려 쓴다(큰 화면에서도 1MB)
const REST = 1300;
// 불빛 한가운데에서 벌어진 정도(그림 반지름의 비율) → 어두운 정도
const DARK: [number, number][] = [[0, 0], [0.055, 0.015], [0.09, 0.14], [0.13, 0.36], [0.17, 0.53], [0.23, 0.64], [1, 0.68]];

/** 어디를 비춰도 어둠이 벽 끝까지 닿는 배율 */
export const torchScale = (w: number, h: number, held = false) => (Math.hypot(w, h) * 2 * (held ? 1.4 : 1)) / SIZE;

const shade = (hex: string, alpha: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

const WallTorch = forwardRef<Torch, { on: boolean }>(({ on }, ref) => {
  const el = useRef<HTMLCanvasElement>(null);
  const timer = useRef(0);
  const lit = useRef(false);

  const out = () => {
    window.clearTimeout(timer.current);
    lit.current = false;
    if (el.current) el.current.style.opacity = '0';
  };

  useEffect(() => {
    const c = el.current?.getContext('2d');
    if (c) {
      const g = c.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE / 2);
      DARK.forEach(([at, dark]) => g.addColorStop(at, shade(COLORS.darkBg, dark)));
      c.fillStyle = g;
      c.fillRect(0, 0, SIZE, SIZE);
    }
    return () => window.clearTimeout(timer.current);
  }, []);
  useEffect(() => { if (!on) out(); }, [on]);

  useImperativeHandle(ref, () => ({
    shine: (x, y, w, h, held) => {
      const s = el.current;
      if (!s || !on) return;
      // 꺼져 있던 불빛은 손이 있는 자리에서 켜지고, 켜진 불빛은 손을 부드럽게 따라온다
      s.style.transition = `opacity .4s ease${lit.current ? ', transform .24s cubic-bezier(.2, .8, .2, 1)' : ''}`;
      s.style.transform = `translate(${(x - SIZE / 2).toFixed(1)}px, ${(y - SIZE / 2).toFixed(1)}px) scale(${torchScale(w, h, held).toFixed(3)})`;
      s.style.opacity = '1';
      lit.current = true;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(out, REST);
    },
    out,
  }), [on]);

  return (
    <canvas ref={el} width={SIZE} height={SIZE} aria-hidden="true" data-torch="" style={{
      position: 'absolute', left: 0, top: 0, zIndex: 1, width: SIZE, height: SIZE, opacity: 0, pointerEvents: 'none', willChange: 'transform, opacity',
    }} />
  );
});

export default WallTorch;
