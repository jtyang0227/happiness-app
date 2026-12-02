import * as React from 'react';
import { cn } from '@/lib/utils';
import type { ArchiveStatus, PermissionStatus } from '@/lib/types';

export function PageHead({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-ink pb-5">
      <div>
        {eyebrow ? <p className="eyebrow mb-2">{eyebrow}</p> : null}
        <h1 className="text-3xl font-extrabold tracking-[-0.03em] md:text-4xl">{title}</h1>
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

const STATUS_LABEL: Record<ArchiveStatus, string> = { draft: 'DRAFT', published: 'PUBLISHED', archived: 'ARCHIVED' };
export function StatusBadge({ status }: { status: ArchiveStatus }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center px-2 font-mono text-[11px] tracking-[0.06em]',
        status === 'published' ? 'bg-ink text-ivory' : status === 'draft' ? 'border border-ink' : 'border border-line text-muted',
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

export const PERMISSION_TEXT: Record<PermissionStatus, string> = {
  unknown: '확인 전',
  permitted: '허락 받음',
  fair_use: '인용(공정 이용)',
  requested: '요청 중',
  denied: '사용 불가',
};

export function PermissionBadge({ value }: { value: PermissionStatus | null }) {
  const v = value ?? 'unknown';
  return (
    <span className={cn('font-mono text-[11px] tracking-[0.04em]', v === 'denied' ? 'text-danger' : v === 'unknown' ? 'text-danger' : 'text-muted')}>
      {PERMISSION_TEXT[v]}
    </span>
  );
}

export function Notice({ tone = 'info', children, role }: { tone?: 'info' | 'error' | 'ok'; children: React.ReactNode; role?: string }) {
  return (
    <div
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
      className={cn('border-l-2 px-4 py-3 font-kr text-sm', tone === 'error' ? 'border-danger bg-paper text-danger' : tone === 'ok' ? 'border-ink bg-paper' : 'border-line bg-paper text-body')}
    >
      {children}
    </div>
  );
}

export function Field({ label, htmlFor, error, hint, children, className }: { label: string; htmlFor?: string; error?: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const id = htmlFor ? `${htmlFor}-msg` : undefined;
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block font-mono text-xs tracking-[0.06em] text-muted uppercase">{label}</label>
      {children}
      {error ? (
        <p id={id} role="alert" className="mt-1.5 font-kr text-[13px] text-danger">{error}</p>
      ) : hint ? (
        <p id={id} className="mt-1.5 font-kr text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
