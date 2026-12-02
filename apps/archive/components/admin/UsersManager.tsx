'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { changeOwnPassword, createUser, setUserDisabled, setUserRole } from '@/lib/actions/users';
import type { Role } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { keepForm } from '@/components/admin/keepForm';
import { Input, Select } from '@/components/ui/input';
import { Field, Notice } from './ui';
import { ConfirmButton } from './ConfirmButton';

type U = { id: string; email: string; displayName: string; role: Role; disabled: boolean; lastLogin: string | null };

export function UsersManager({ users, meId }: { users: U[]; meId: string }) {
  const router = useRouter();
  const [state, action, pending] = React.useActionState(createUser, null);
  const [msg, setMsg] = React.useState<{ ok: boolean; message?: string } | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => { if (state?.ok) formRef.current?.reset(); }, [state]);
  const run = async (p: Promise<{ ok: boolean; message?: string }>) => { setMsg(await p); router.refresh(); };
  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="h-list">
        <h2 id="h-list" className="eyebrow mb-3">Accounts</h2>
        {msg ? <div className="mb-3"><Notice tone={msg.ok ? 'ok' : 'error'}>{msg.message}</Notice></div> : null}
        <div className="overflow-x-auto border-t border-ink">
          <table className="w-full min-w-[640px] text-left">
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={`border-b border-line ${u.disabled ? 'opacity-50' : ''}`}>
                  <td className="py-3 pr-3"><p className="font-kr text-[15px]">{u.displayName}{u.id === meId ? ' (나)' : ''}</p><p className="meta">{u.email}</p></td>
                  <td className="py-3 pr-3">
                    <label className="sr-only" htmlFor={`role-${u.id}`}>{u.displayName} 역할</label>
                    <Select id={`role-${u.id}`} className="h-9 w-32" value={u.role} disabled={u.disabled} onChange={(e) => run(setUserRole(u.id, e.target.value as Role))}>
                      <option value="admin">ADMIN</option>
                      <option value="editor">EDITOR</option>
                    </Select>
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs text-muted">{u.lastLogin ? `최근 로그인 ${formatDate(u.lastLogin)}` : '로그인 기록 없음'}</td>
                  <td className="py-3 text-right">
                    {u.id === meId ? null : u.disabled ? (
                      <Button size="sm" variant="quiet" onClick={() => run(setUserDisabled(u.id, false))}>다시 활성화</Button>
                    ) : (
                      <ConfirmButton confirmLabel="로그인 막기" onConfirm={() => run(setUserDisabled(u.id, true))}>비활성화</ConfirmButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="meta mt-3">ADMIN: 모든 기능 · EDITOR: 자료·컬렉션·분류 편집(삭제·사용자·설정 제외) · 방문자(VISITOR)는 로그인 없이 공개 화면만.</p>
      </section>

      <section aria-labelledby="h-new" className="max-w-xl">
        <h2 id="h-new" className="eyebrow mb-3">New account</h2>
        <form ref={formRef} onSubmit={keepForm(action)} className="flex flex-col gap-4">
          {state ? <Notice tone={state.ok ? 'ok' : 'error'}>{state.message}</Notice> : null}
          <Field label="Name" htmlFor="nu-name"><Input id="nu-name" name="displayName" required maxLength={60} /></Field>
          <Field label="Email" htmlFor="nu-email"><Input id="nu-email" name="email" type="email" required autoComplete="off" /></Field>
          <Field label="Role" htmlFor="nu-role"><Select id="nu-role" name="role" defaultValue="editor"><option value="editor">EDITOR</option><option value="admin">ADMIN</option></Select></Field>
          <Field label="Temporary password" htmlFor="nu-pw" hint="12자 이상. 본인에게 따로 전달하고 첫 로그인 뒤 바꾸게 하세요."><Input id="nu-pw" name="password" type="password" minLength={12} required autoComplete="new-password" /></Field>
          <Button type="submit" disabled={pending} className="self-start">{pending ? '만드는 중…' : 'CREATE ACCOUNT'}</Button>
        </form>
      </section>
    </div>
  );
}

export function PasswordForm() {
  const [state, action, pending] = React.useActionState(changeOwnPassword, null);
  return (
    <form onSubmit={keepForm(action)} className="flex max-w-xl flex-col gap-4">
      {state ? <Notice tone={state.ok ? 'ok' : 'error'}>{state.message}</Notice> : null}
      <Field label="New password" htmlFor="my-pw" hint="12자 이상"><Input id="my-pw" name="password" type="password" minLength={12} required autoComplete="new-password" /></Field>
      <Button type="submit" variant="outline" disabled={pending} className="self-start">CHANGE PASSWORD</Button>
    </form>
  );
}
