import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

// shadcn/ui Button을 이 앱 디자인(각진 모서리·대문자 자간)에 맞춘 것.
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold tracking-[0.08em] transition-colors disabled:pointer-events-none disabled:opacity-40 cursor-pointer',
  {
    variants: {
      variant: {
        solid: 'bg-ink text-ivory hover:bg-[#2B2A28]',
        outline: 'border border-ink bg-transparent text-ink hover:bg-ink hover:text-ivory',
        quiet: 'border border-line bg-transparent text-ink hover:border-ink',
        ghost: 'bg-transparent text-ink hover:text-muted',
        danger: 'bg-danger text-paper hover:bg-[#82190F]',
      },
      size: {
        sm: 'h-9 px-3.5 text-xs',
        md: 'h-11 px-5 text-[13px]',
        lg: 'h-13 px-7 text-sm',
        icon: 'h-11 w-11',
      },
    },
    defaultVariants: { variant: 'solid', size: 'md' },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, asChild = false, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button';
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
