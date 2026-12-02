import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { slugify } from '../utils';

export type ActionState = { ok: boolean; message?: string; errors?: Record<string, string>; id?: string } | null;

/** 한글만 있는 이름도 slug가 생기도록: 영문이 없으면 짧은 해시를 붙인다. */
export function slugOrHash(name: string, prefix = 'x') {
  const s = slugify(name);
  if (s) return s;
  return `${prefix}-${createHash('sha1').update(name).digest('hex').slice(0, 8)}`;
}

export function revalidatePublic(slug?: string) {
  revalidatePath('/');
  revalidatePath('/archive');
  revalidatePath('/collections', 'layout');
  revalidatePath('/discover');
  if (slug) revalidatePath(`/archive/${slug}`);
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
