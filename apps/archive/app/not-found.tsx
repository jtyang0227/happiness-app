import Link from 'next/link';
import './globals.css';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col justify-center gap-6 bg-ivory px-4 md:px-10">
      <p className="eyebrow">404 — NOT ARCHIVED</p>
      <h1 className="text-[52px] leading-[0.92] font-extrabold tracking-[-0.045em] md:text-[112px]">This page isn’t in the archive.</h1>
      <p className="prose-kr">주소가 바뀌었거나 아직 공개되지 않은 자료입니다.</p>
      <div className="flex gap-3">
        <Link href="/archive" className="flex h-12 items-center bg-ink px-6 text-sm font-semibold tracking-[0.08em] text-ivory">ARCHIVE 보기 →</Link>
        <Link href="/" className="flex h-12 items-center border border-ink px-6 text-sm font-semibold tracking-[0.08em]">HOME</Link>
      </div>
    </main>
  );
}
