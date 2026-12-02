import Link from 'next/link';
import { safeHref } from '@/lib/safe-url';
import { getSiteSettings } from '@/lib/settings';

export async function SiteFooter() {
  const { contactEmail: contact, instagramUrl } = await getSiteSettings();
  const instagram = safeHref(instagramUrl);
  return (
    <footer className="mt-auto grid grid-cols-4 gap-x-6 gap-y-10 bg-ink px-4 pt-14 pb-10 text-ivory md:grid-cols-12 md:px-10">
      <div className="col-span-4 md:col-span-5">
        <p className="mb-3 font-extrabold tracking-[0.12em]">HAPPINESS</p>
        <p className="font-kr text-sm leading-[1.7] text-[#BDBAB3]">
          A Living Archive of Inspiration. 영감이 되는 자료를 수집하고 분류합니다.
        </p>
      </div>
      <nav aria-label="푸터 메뉴" className="col-span-2 flex flex-col gap-2.5 text-[13px] tracking-[0.08em] md:col-span-3 md:col-start-7">
        <Link href="/archive" className="hover:text-[#BDBAB3]">ARCHIVE</Link>
        <Link href="/collections" className="hover:text-[#BDBAB3]">COLLECTIONS</Link>
        <Link href="/discover" className="hover:text-[#BDBAB3]">DISCOVER</Link>
        <Link href="/about" className="hover:text-[#BDBAB3]">ABOUT</Link>
      </nav>
      <div className="col-span-2 flex flex-col gap-2.5 text-[13px] tracking-[0.08em] md:col-span-3">
        {contact ? <a href={`mailto:${contact}`} className="hover:text-[#BDBAB3]">CONTACT</a> : <Link href="/about#contact" className="hover:text-[#BDBAB3]">CONTACT</Link>}
        {instagram ? <a href={instagram} target="_blank" rel="noopener noreferrer" className="hover:text-[#BDBAB3]">INSTAGRAM ↗</a> : null}
      </div>
      <p className="col-span-4 border-t border-[#3A3A37] pt-6 font-mono text-[11px] text-[#BDBAB3] md:col-span-12">
        © {new Date().getFullYear()} HAPPINESS · 모든 자료의 권리는 각 출처와 제작자에게 있습니다.
      </p>
    </footer>
  );
}
