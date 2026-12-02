'use client';
import * as React from 'react';
import { loginAction } from '@/lib/actions/session';
import { Button } from '@/components/ui/button';
import { keepForm } from '@/components/admin/keepForm';
import { Input } from '@/components/ui/input';
import { Field, Notice } from '@/components/admin/ui';

export function LoginForm() {
  const [state, action, pending] = React.useActionState(loginAction, null);
  return (
    <form onSubmit={keepForm(action)} className="flex flex-col gap-5" noValidate>
      {state && !state.ok ? <Notice tone="error">{state.message}</Notice> : null}
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" disabled={pending} className="mt-2 w-full">{pending ? '확인 중…' : 'LOG IN'}</Button>
    </form>
  );
}
