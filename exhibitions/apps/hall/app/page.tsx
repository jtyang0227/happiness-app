import Image from 'next/image';
import Link from 'next/link';
import { LINK } from './link';
import { WORKS } from './works';

/** 두 칸으로 놓고 하나가 남으면 마지막 작품이 한 줄을 다 쓴다 */
const isWide = (i: number) => i === WORKS.length - 1 && i % 2 === 0;

export default function Hall() {
  return (
    <main className="mx-auto max-w-6xl px-5 pt-16 pb-10 break-keep md:px-10 md:pt-28">
      <h1 className="font-serif text-4xl leading-tight md:text-6xl">하늘을 읽는 세 방</h1>
      <p className="mt-6 max-w-md leading-7 text-paper/80">하늘의 실제 자리를 계산하는 데서 시작했다. 하나는 1941년의 밤, 하나는 지금, 하나는 오늘 해가 뜨는 쪽에 상상을 더한 것이다.</p>

      <ul className="mt-16 grid gap-14 md:mt-24 md:grid-cols-2 md:gap-x-10 md:gap-y-20">
        {WORKS.map((w, i) => (
          <li key={w.slug} className={isWide(i) ? 'md:col-span-2' : undefined}>
            <Link href={`/rooms/${w.slug}/`} className="group block focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-signal">
              <span className={`block aspect-[4/3] overflow-hidden bg-ink-2 ${isWide(i) ? 'md:aspect-[21/9]' : ''}`}>
                <Image src={`/rooms/${w.slug}.jpg`} alt="" width={1200} height={900} priority className="size-full object-cover opacity-85 transition-opacity duration-500 group-hover:opacity-100" />
              </span>
              <span className="mt-5 flex items-baseline justify-between gap-4">
                <span className="font-serif text-2xl underline decoration-transparent decoration-1 underline-offset-8 transition-colors duration-300 group-hover:decoration-paper/60 md:text-3xl">{w.title}</span>
                <span className="text-sm text-paper/70">{w.time}</span>
              </span>
              <span className="mt-3 block leading-7 text-paper/80">{w.line}</span>
            </Link>
          </li>
        ))}
      </ul>

      <footer className="mt-20 -ml-3"><Link href="/about/" className={LINK}>참고한 작품과 자료</Link></footer>
    </main>
  );
}
