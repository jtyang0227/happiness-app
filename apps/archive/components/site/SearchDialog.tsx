'use client';
import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useRouter } from 'next/navigation';
import { Search, X } from 'lucide-react';

/** 헤더 검색: 버튼 또는 ⌘K / Ctrl+K 로 연다. 제출하면 /search?q= 로 이동. */
export function SearchDialog({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const router = useRouter();

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(term)}`);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        {compact ? (
          <button type="button" aria-label="검색" className="grid h-11 w-11 place-items-center">
            <Search size={18} aria-hidden />
          </button>
        ) : (
          <button
            type="button"
            className="flex h-11 items-center gap-2 border border-ink px-4 text-[13px] font-medium tracking-[0.08em] hover:bg-ink hover:text-ivory"
          >
            <Search size={16} aria-hidden />
            SEARCH
            <kbd className="ml-1 font-mono text-[11px] text-muted">⌘K</kbd>
          </button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/40" />
        <Dialog.Content className="fixed inset-x-0 top-0 z-50 border-b border-ink bg-ivory px-4 pt-4 pb-8 md:px-10 md:pt-8">
          <div className="mx-auto max-w-4xl">
            <div className="mb-6 flex items-center justify-between">
              <Dialog.Title className="font-mono text-xs tracking-[0.08em] text-muted">SEARCH THE ARCHIVE</Dialog.Title>
              <Dialog.Close className="grid h-11 w-11 place-items-center" aria-label="검색 닫기">
                <X size={20} aria-hidden />
              </Dialog.Close>
            </div>
            <Dialog.Description className="sr-only">제목, 태그, 제작자, 출처로 검색합니다.</Dialog.Description>
            <form onSubmit={submit} role="search" className="flex items-center gap-3 border-b-2 border-ink">
              <Search size={22} aria-hidden />
              <label htmlFor="site-search" className="sr-only">아카이브 검색</label>
              <input
                id="site-search"
                type="search"
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                maxLength={100}
                placeholder="제목, 태그, 제작자, 출처"
                className="h-16 flex-1 bg-transparent font-kr text-2xl outline-none placeholder:text-stone md:text-4xl"
              />
              <button type="submit" className="h-11 px-2 text-[13px] font-semibold tracking-[0.08em]">ENTER ↵</button>
            </form>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
