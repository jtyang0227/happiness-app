'use client';
import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

export function SheetContent({
  side = 'right',
  title,
  className,
  children,
}: {
  side?: 'right' | 'bottom' | 'top' | 'left';
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/40" />
      <Dialog.Content
        className={cn(
          'fixed z-50 flex flex-col bg-ivory text-ink focus:outline-none',
          side === 'right' && 'inset-y-0 right-0 w-full max-w-sm border-l border-line',
          side === 'left' && 'inset-y-0 left-0 w-full max-w-xs border-r border-line',
          side === 'bottom' && 'inset-x-0 bottom-0 max-h-[85vh] border-t border-ink',
          side === 'top' && 'inset-x-0 top-0 border-b border-ink',
          className,
        )}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
          <Dialog.Title className="font-mono text-xs tracking-[0.08em] text-muted">{title}</Dialog.Title>
          <Dialog.Close className="grid h-11 w-11 place-items-center" aria-label="닫기">
            <X size={20} aria-hidden />
          </Dialog.Close>
        </div>
        <Dialog.Description className="sr-only">{title}</Dialog.Description>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
