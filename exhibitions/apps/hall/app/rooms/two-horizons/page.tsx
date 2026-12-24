import type { Metadata } from 'next';
import Link from 'next/link';
import { TwoHorizons } from '@exhibit/room-two-horizons';
import { LINK } from '../../link';

export const metadata: Metadata = { title: '마주 보는 두 지평선' };

export default function Page() {
  return <TwoHorizons assets="/rooms/two-horizons" exit={<Link href="/" className={LINK}>전시실로</Link>} />;
}
