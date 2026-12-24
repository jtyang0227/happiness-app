import type { Metadata } from 'next';
import Link from 'next/link';
import { LightTable } from '@exhibit/room-light-table';
import { LINK } from '../../link';

export const metadata: Metadata = { title: '빛의 시간표' };

export default function Page() {
  return <LightTable exit={<Link href="/" className={LINK}>전시실로</Link>} />;
}
