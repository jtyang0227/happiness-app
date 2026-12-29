import React, { useEffect, useRef } from 'react';

// 벽의 빛이 바닥에 비친 자리 — 실제 전시장에서 벽 그림이 바닥에 번져 보이는 것처럼, 아래 줄에 사진 맨 아래가 뒤집혀 비친다.
// 사진이 바뀔 때 한 번만 아주 작게(96×10칸) 그려 늘려 쓰므로 벽이 도는 동안 드는 힘이 없다.

const CELLS: [number, number] = [96, 10];

/** 벽(w×h)을 가득 채운 사진(iw×ih)에서 벽 맨 아래 low 높이만큼이 차지하는 자리 */
export function floorStrip(iw: number, ih: number, w: number, h: number, low: number): [number, number, number, number] {
  const scale = Math.max(w / iw, h / ih);
  const wide = w / scale;
  const strip = Math.min(low, h) / scale;
  return [(iw - wide) / 2, (ih + h / scale) / 2 - strip, wide, strip];
}

/** 아래 줄의 첫 아이로 넣는다. 줄의 바로 앞 형제가 벽이다 */
export default function WallFloor({ src }: { src?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const top = useRef(0);

  useEffect(() => {
    const floor = el.current;
    const bar = floor?.parentElement;
    const wall = bar?.previousElementSibling;
    if (!floor || !bar || !wall || !src) return undefined;
    const photo = new Image();
    let shown = false;
    const paint = (sheet: Element) => {
      const c = (sheet as HTMLCanvasElement).getContext('2d');
      const [w, h] = [wall.clientWidth, wall.clientHeight];
      if (!c || !w || !h || !photo.naturalWidth) return;
      c.imageSmoothingQuality = 'high';
      c.setTransform(1, 0, 0, -1, 0, CELLS[1]);
      c.drawImage(photo, ...floorStrip(photo.naturalWidth, photo.naturalHeight, w, h, bar.clientHeight), 0, 0, ...CELLS);
    };
    // 새 사진은 뒤에 있던 장에 그려 천천히 겹친다
    photo.onload = () => {
      top.current = 1 - top.current;
      shown = true;
      paint(floor.children[top.current]);
      Array.from(floor.children).forEach((sheet, i) => sheet.classList.toggle('on', i === top.current));
    };
    photo.src = src;
    const again = new ResizeObserver(() => { if (shown) paint(floor.children[top.current]); });
    again.observe(wall);
    return () => { photo.onload = null; again.disconnect(); };
  }, [src]);

  return (
    <div ref={el} className="xw-floor" aria-hidden="true">
      <canvas width={CELLS[0]} height={CELLS[1]} />
      <canvas width={CELLS[0]} height={CELLS[1]} />
    </div>
  );
}
