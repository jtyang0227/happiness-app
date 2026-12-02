'use client';
import * as React from 'react';
import { saveSettings } from '@/lib/actions/settings';
import { Button } from '@/components/ui/button';
import { keepForm } from '@/components/admin/keepForm';
import { Input } from '@/components/ui/input';
import { Field, Notice } from './ui';

export function SettingsForm({ values }: { values: { contactEmail: string; instagramUrl: string } }) {
  const [state, action, pending] = React.useActionState(saveSettings, null);
  return (
    <form onSubmit={keepForm(action)} className="flex max-w-xl flex-col gap-5">
      {state ? <Notice tone={state.ok ? 'ok' : 'error'}>{state.message}</Notice> : null}
      <Field label="Contact email" htmlFor="s-email" hint="ABOUT·푸터의 연락처. 비우면 환경 변수 값을 씁니다."><Input id="s-email" name="contact_email" type="email" defaultValue={values.contactEmail} /></Field>
      <Field label="Instagram URL" htmlFor="s-ig"><Input id="s-ig" name="instagram_url" type="url" defaultValue={values.instagramUrl} placeholder="https://instagram.com/…" /></Field>
      <Button type="submit" disabled={pending} className="self-start">SAVE</Button>
    </form>
  );
}
