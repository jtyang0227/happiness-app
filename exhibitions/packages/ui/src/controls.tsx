'use client';

import { useId, type ButtonHTMLAttributes } from 'react';
import { cx } from './cx';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal';

/** 글자만 있는 단추. 누를 수 있는 높이는 44px */
export function TextButton({ className, pressed, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { pressed?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cx(
        'inline-flex min-h-11 cursor-pointer items-center px-3 text-sm whitespace-nowrap transition-colors duration-200',
        'text-paper/75 hover:text-paper active:text-signal disabled:cursor-default disabled:opacity-40',
        'aria-pressed:text-signal aria-pressed:underline aria-pressed:decoration-1 aria-pressed:underline-offset-8',
        FOCUS,
        className,
      )}
      {...rest}
    />
  );
}

/** 둘 이상 가운데 하나 고르기. 화살표 키로 옮겨 가는 것은 라디오 단추가 맡는다 */
export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (next: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex items-center">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className="inline-flex min-h-11 cursor-pointer items-center px-3 text-sm whitespace-nowrap text-paper/75 transition-colors duration-200 hover:text-paper has-checked:text-signal has-checked:underline has-checked:decoration-1 has-checked:underline-offset-8 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-signal"
        >
          <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} className="sr-only" />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
