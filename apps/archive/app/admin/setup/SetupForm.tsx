'use client';
import * as React from 'react';
import { setupAdminAction } from '@/lib/actions/setup';
import { Button } from '@/components/ui/button';
import { keepForm } from '@/components/admin/keepForm';
import { Input } from '@/components/ui/input';
import { Field, Notice } from '@/components/admin/ui';

export function SetupForm() {
  const [state, action, pending] = React.useActionState(setupAdminAction, null);
  return (
    <form onSubmit={keepForm(action)} className="flex flex-col gap-5" noValidate>
      {state && !state.ok ? <Notice tone="error">{state.message}</Notice> : null}
      <Field label="Setup code" htmlFor="code">
        <Input id="code" name="code" autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX" required autoFocus />
      </Field>
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required />
      </Field>
      <Field label="Password (12자 이상)" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required />
      </Field>
      <Field label="Password 확인" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required />
      </Field>
      <Button type="submit" disabled={pending} className="mt-2 w-full">{pending ? '만드는 중…' : '관리자 만들기'}</Button>
    </form>
  );
}
