import type { Metadata } from 'next';
import Link from 'next/link';
import { StarNight } from '@exhibit/room-star-night';
import { LINK } from '../../link';

export const metadata: Metadata = { title: '별 헤는 밤' };

export default function Page() {
  return (
    <StarNight
      exit={<Link href="/" className={LINK}>전시실로</Link>}
      more={<p className="mt-6 -ml-3"><Link href="/rooms/star-night/wall/" className={LINK}>여러 화면에 걸기</Link></p>}
    />
  );
}
