import { unstable_cache } from 'next/cache';
import { db } from './db';

/** 사이트 설정(관리자 Settings). 값이 없으면 환경 변수로 대신한다. */
export const getSiteSettings = unstable_cache(
  async () => {
    const rows = await db()`select key, value from settings where key in ('contact_email', 'instagram_url')`;
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value as string]));
    return {
      contactEmail: (m.contact_email as string) || process.env.NEXT_PUBLIC_CONTACT_EMAIL || '',
      instagramUrl: (m.instagram_url as string) || process.env.NEXT_PUBLIC_INSTAGRAM_URL || '',
    };
  },
  ['site-settings'],
  { revalidate: 300, tags: ['site-settings'] },
);
