import type { Metadata } from 'next';
import { WallScreen } from '@exhibit/room-star-night';
import { COUNTS } from '../counts';

export const metadata: Metadata = { title: '별 헤는 밤, 이어 붙인 화면' };
export const dynamicParams = false;

/** 3-2는 화면 세 대 가운데 왼쪽에서 두 번째 */
export const generateStaticParams = () => COUNTS.flatMap((n) => Array.from({ length: n }, (_, i) => ({ screen: `${n}-${i + 1}` })));

export default async function Page({ params }: { params: Promise<{ screen: string }> }) {
  const [count = 1, nth = 1] = (await params).screen.split('-').map(Number);
  return <main className="h-dvh cursor-none"><WallScreen index={nth - 1} count={count} /></main>;
}
