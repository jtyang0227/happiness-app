import Link from 'next/link';

export function SectionHead({ no, title, href, linkLabel = 'VIEW ALL →' }: { no: string; title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-8 flex items-baseline justify-between gap-4 md:mb-10">
      <div className="flex items-baseline gap-4 md:gap-6">
        <span className="font-mono text-[13px] text-muted">{no}</span>
        <h2 className="text-[28px] font-extrabold tracking-[-0.03em] md:text-[40px]">{title}</h2>
      </div>
      {href ? (
        <Link href={href} className="shrink-0 text-xs font-medium tracking-[0.08em] underline-offset-4 hover:underline md:text-[13px]">
          {linkLabel}
        </Link>
      ) : null}
    </div>
  );
}
