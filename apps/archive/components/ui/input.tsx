import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(
        'h-11 w-full border border-line bg-paper px-3 font-kr text-[15px] text-ink placeholder:text-muted focus:border-ink focus:outline-none aria-[invalid=true]:border-danger',
        className,
      )}
      {...props}
    />
  );
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'min-h-28 w-full border border-line bg-paper px-3 py-2.5 font-kr text-[15px] leading-relaxed text-ink placeholder:text-muted focus:border-ink focus:outline-none',
        className,
      )}
      {...props}
    />
  );
});

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('mb-1.5 block font-mono text-xs tracking-[0.06em] text-muted uppercase', className)} {...props} />;
}

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn('h-11 w-full border border-line bg-paper px-3 font-kr text-[15px] text-ink focus:border-ink focus:outline-none', className)}
      {...props}
    />
  );
});
