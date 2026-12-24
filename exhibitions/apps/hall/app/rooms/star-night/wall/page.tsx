import type { Metadata } from 'next';
import Link from 'next/link';
import { LINK } from '../../../link';
import { WallSetup } from './WallSetup';

export const metadata: Metadata = { title: '별 헤는 밤, 여러 화면에 걸기' };

export default function Page() {
  return (
    <main className="mx-auto max-w-7xl px-5 pt-4 pb-20 break-keep md:px-10">
      <nav className="-ml-3"><Link href="/rooms/star-night/" className={LINK}>별 헤는 밤으로</Link></nav>
      <h1 className="mt-10 font-serif text-3xl md:text-5xl">여러 화면에 걸기</h1>
      <p className="mt-6 max-w-xl leading-7 text-paper/85">밤하늘 하나를 화면 여러 대에 나누어 두른다. 화면마다 제 주소를 열고 전체 화면으로 바꾸면 된다. 화면끼리 연락하지 않고 시계만 보고 맞추므로 기기의 시각이 맞아야 하고, 화면 크기는 모두 같아야 한다.</p>
      <div className="mt-10"><WallSetup /></div>
    </main>
  );
}
