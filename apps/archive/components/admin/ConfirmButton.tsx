'use client';
import * as React from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';

/** 위험한 동작은 두 번 눌러야 실행된다. 첫 클릭 뒤 4초 안에 다시 눌러야 하고, 문구가 바뀐다. */
export function ConfirmButton({ onConfirm, confirmLabel = '정말 실행', children, variant = 'quiet', ...rest }: ButtonProps & { onConfirm: () => void | Promise<void>; confirmLabel?: string }) {
  const [armed, setArmed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button
      type="button"
      size="sm"
      variant={armed ? 'danger' : variant}
      disabled={busy || rest.disabled}
      aria-live="polite"
      onClick={async () => {
        if (!armed) return setArmed(true);
        setBusy(true);
        try {
          await onConfirm();
        } finally {
          setBusy(false);
          setArmed(false);
        }
      }}
      {...rest}
    >
      {busy ? '처리 중…' : armed ? confirmLabel : children}
    </Button>
  );
}
