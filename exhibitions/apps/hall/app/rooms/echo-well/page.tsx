import type { Metadata } from 'next';
import Link from 'next/link';
import { EchoWell } from '@exhibit/room-echo-well';
import { LINK } from '../../link';

export const metadata: Metadata = { title: '소리로 보는 방' };

export default function Page() {
  return <EchoWell still="/rooms/echo-well/still.jpg" exit={<Link href="/" className={LINK}>전시실로</Link>} />;
}
