'use client';

import Link from 'next/link';
import { useState } from 'react';
import { WallScreen } from '@exhibit/room-star-night';
import { Choice, cx } from '@exhibit/ui';
import { LINK } from '../../../link';
import { COUNTS } from './counts';

type Shape = 'wide' | 'tall';

/** 몇 대를 어떻게 걸지 고르면 그 벽을 작게 보여 주고, 화면마다 열 주소를 준다 */
export function WallSetup() {
  const [count, setCount] = useState('3');
  const [shape, setShape] = useState<Shape>('wide');
  const screens = Array.from({ length: Number(count) }, (_, i) => i);
  return (
    <>
      <div className="-ml-3 flex flex-wrap gap-x-6">
        <Choice label="화면 수" value={count} onChange={setCount} options={COUNTS.map((n) => ({ value: String(n), label: `${n}대` }))} />
        <Choice label="화면 방향" value={shape} onChange={setShape} options={[{ value: 'wide', label: '가로로' }, { value: 'tall', label: '세로로' }]} />
      </div>

      <div className={cx('mt-4 flex gap-1 md:gap-1.5', shape === 'tall' && 'max-w-3xl')}>
        {screens.map((i) => (
          <div key={`${count}-${i}`} className={cx('min-w-0 flex-1', shape === 'wide' ? 'aspect-video' : 'aspect-9/16')}><WallScreen index={i} count={screens.length} /></div>
        ))}
      </div>

      <ol className="-ml-3 mt-4 flex flex-wrap">
        {screens.map((i) => (
          <li key={i}><Link href={`/rooms/star-night/wall/${count}-${i + 1}/`} target="_blank" className={LINK}>왼쪽에서 {i + 1}번째 화면 열기</Link></li>
        ))}
      </ol>
    </>
  );
}
