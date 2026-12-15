import React, { useEffect, useRef, useState } from 'react';

// ② 숫자 카운트업 — 값이 처음 보이거나 바뀌면 이전 값에서 새 값까지 짧게 올라간다.
// 화면 읽기 프로그램에는 최종 값만 읽히고(sr-only), 움직임 줄이기 설정이면 바로 최종 값.
function reducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export default function CountUp({ value, duration = 600, format, style, className }: {
  value: number | null | undefined;
  duration?: number;
  format?: (n: number) => string;
  style?: React.CSSProperties;
  className?: string;
}) {
  const target = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const [shown, setShown] = useState(() => (reducedMotion() ? target : 0));
  const fromRef = useRef(shown);
  const rafRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    if (from === target || reducedMotion() || duration <= 0) {
      fromRef.current = target;
      setShown(target);
      return undefined;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = Math.round(from + (target - from) * eased);
      fromRef.current = v;
      setShown(v);
      if (t < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration]);

  const fmt = format || ((n: number) => n.toLocaleString('ko-KR'));
  return (
    <span className={className} style={{ fontVariantNumeric: 'tabular-nums', ...style }}>
      <span aria-hidden="true">{fmt(shown)}</span>
      <span className="sr-only">{fmt(target)}</span>
    </span>
  );
}
