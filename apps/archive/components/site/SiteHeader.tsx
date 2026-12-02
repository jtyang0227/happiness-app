import Link from 'next/link';
import { NavLinks } from './NavLinks';
import { SearchDialog } from './SearchDialog';
import { MobileMenu } from './MobileMenu';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ivory">
      <div className="flex h-14 items-center justify-between px-4 md:h-[72px] md:px-10">
        <Link href="/" className="text-base font-extrabold tracking-[0.12em] md:text-lg">
          HAPPINESS
        </Link>
        <nav aria-label="주 메뉴" className="hidden gap-8 text-[13px] font-medium tracking-[0.08em] lg:flex">
          <NavLinks />
        </nav>
        <div className="hidden lg:block">
          <SearchDialog />
        </div>
        <div className="flex lg:hidden">
          <SearchDialog compact />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
