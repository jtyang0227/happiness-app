'use client';
import * as React from 'react';
import { Menu } from 'lucide-react';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { AdminNav } from './AdminNav';

export function AdminMobileMenu({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button type="button" className="grid h-11 w-11 place-items-center lg:hidden" aria-label="관리자 메뉴 열기">
          <Menu size={20} aria-hidden />
        </button>
      </SheetTrigger>
      <SheetContent side="left" title="ADMIN">
        <div className="py-2">
          <AdminNav isAdmin={isAdmin} onNavigate={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
