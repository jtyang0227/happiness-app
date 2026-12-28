import type { Metadata } from 'next';
import Link from 'next/link';
import { SingingSand } from '@exhibit/room-singing-sand';
import { LINK } from '../../link';

export const metadata: Metadata = { title: '노래하는 모래' };

export default function Page() {
  return <SingingSand still="/rooms/singing-sand/still.jpg" exit={<Link href="/" className={LINK}>전시실로</Link>} />;
}
