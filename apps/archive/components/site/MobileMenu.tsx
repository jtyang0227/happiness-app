'use client';
import * as React from 'react';
import { Menu } from 'lucide-react';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { NavLinks } from './NavLinks';

export function MobileMenu() {
  const [open, setOpen] = React.useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button type="button" aria-label="메뉴 열기" className="grid h-11 w-11 place-items-center">
          <Menu size={20} aria-hidden />
        </button>
      </SheetTrigger>
      <SheetContent title="MENU">
        <nav aria-label="모바일 메뉴" className="flex flex-col px-4 py-6 text-[32px] font-extrabold tracking-[-0.03em]">
          <NavLinks className="py-2" onNavigate={() => setOpen(false)} />
        </nav>
      </SheetContent>
    </Sheet>
  );
}
