import { FORMAT_SLUGS, type SortMode, type ViewMode } from './types';

export interface ArchiveParams {
  format?: string;
  subject?: string;
  tags: string[];
  q?: string;
  from?: number;
  sort: SortMode;
  view: ViewMode;
}

const SORTS: SortMode[] = ['latest', 'oldest', 'title', 'number'];
const VIEWS: ViewMode[] = ['masonry', 'editorial', 'list'];
const SLUG = /^[a-z0-9-]{1,60}$/;

type Input = Record<string, string | string[] | undefined> | URLSearchParams;

function get(input: Input, key: string): string | undefined {
  if (input instanceof URLSearchParams) return input.get(key) ?? undefined;
  const v = input[key];
  return Array.isArray(v) ? v[0] : v;
}

/** URL 쿼리를 검증된 필터 상태로. 모르는 값은 버린다(조용히 기본값). */
export function parseArchiveParams(input: Input): ArchiveParams {
  const format = get(input, 'format');
  const subject = get(input, 'subject');
  const sort = get(input, 'sort') as SortMode;
  const view = get(input, 'view') as ViewMode;
  const from = Number(get(input, 'from'));
  const q = (get(input, 'q') ?? '').trim().slice(0, 100);
  return {
    format: format && (FORMAT_SLUGS as readonly string[]).includes(format) ? format : undefined,
    subject: subject && SLUG.test(subject) ? subject : undefined,
    tags: (get(input, 'tags') ?? '').split(',').map((t) => t.trim()).filter((t) => SLUG.test(t)).slice(0, 5),
    q: q || undefined,
    from: Number.isInteger(from) && from >= 1900 && from <= 2100 ? from : undefined,
    sort: SORTS.includes(sort) ? sort : 'latest',
    view: VIEWS.includes(view) ? view : 'masonry',
  };
}

/** 기본값은 쿼리에서 빼서 URL을 짧게 유지한다. */
export function toQuery(p: Partial<ArchiveParams>) {
  const sp = new URLSearchParams();
  if (p.format) sp.set('format', p.format);
  if (p.subject) sp.set('subject', p.subject);
  if (p.tags && p.tags.length) sp.set('tags', p.tags.join(','));
  if (p.from) sp.set('from', String(p.from));
  if (p.q) sp.set('q', p.q);
  if (p.sort && p.sort !== 'latest') sp.set('sort', p.sort);
  if (p.view && p.view !== 'masonry') sp.set('view', p.view);
  return sp.toString();
}
