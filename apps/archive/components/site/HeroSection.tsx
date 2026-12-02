import Link from 'next/link';
import { archiveNo } from '@/lib/utils';

export function HeroSection({ total }: { total: number }) {
  return (
    <section className="grid grid-cols-4 gap-x-6 border-b border-line px-4 pt-14 pb-12 md:grid-cols-12 md:px-10 md:pt-24 md:pb-18">
      <p className="eyebrow col-span-4 mb-8 md:col-span-12 md:mb-10">
        A LIVING ARCHIVE OF INSPIRATION — {archiveNo(1)} → {archiveNo(Math.max(total, 1)).replace('No. ', '')}
      </p>
      <h1 className="col-span-4 text-[52px] leading-[0.94] font-extrabold tracking-[-0.045em] sm:text-[72px] md:col-span-11 lg:text-[112px] xl:col-span-10 xl:text-[128px]">
        A collection of things that inspire.
      </h1>
      <p className="prose-kr col-span-4 mt-10 text-base whitespace-pre-line md:col-span-6 md:mt-14 md:text-lg lg:col-span-5">
        {'이미지, 텍스트, 공간과 오브젝트.\n일상 속에서 발견한 영감의 조각들을 수집합니다.'}
      </p>
      <div className="col-span-4 mt-10 flex items-end justify-between md:col-span-4 md:col-start-9 md:flex-col md:items-end md:gap-5 md:self-end">
        <Link href="/archive" className="flex h-13 items-center gap-3 bg-ink px-7 text-sm font-semibold tracking-[0.08em] text-ivory hover:bg-[#2B2A28]">
          ARCHIVE 보기 →
        </Link>
        <span className="font-mono text-xs text-muted" aria-hidden>SCROLL ↓</span>
      </div>
    </section>
  );
}
