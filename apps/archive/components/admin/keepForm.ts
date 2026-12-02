import * as React from 'react';

/**
 * React 19는 <form action>이 끝나면 비제어 입력을 비운다. 실패했을 때 입력이 사라지지 않도록
 * onSubmit으로 직접 액션을 부른다(성공 시 비울 곳은 호출한 쪽에서 form.reset()).
 */
export function keepForm(action: (fd: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    React.startTransition(() => action(fd));
  };
}
