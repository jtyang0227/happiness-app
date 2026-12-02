'use client';

export default function SiteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col gap-6 px-4 py-24 md:px-10">
      <p className="eyebrow">ERROR</p>
      <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.04em] md:text-[72px]">Something went wrong.</h1>
      <p className="prose-kr">잠시 뒤 다시 시도해 주세요.</p>
      <button type="button" onClick={reset} className="h-12 self-start border border-ink px-6 text-sm font-semibold tracking-[0.08em] hover:bg-ink hover:text-ivory">
        다시 시도
      </button>
    </div>
  );
}
