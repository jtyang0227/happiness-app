import type { FormatSlug } from '@/lib/types';

/** 형식별 상세 정보 항목. 공개 상세 화면(FormatDetail)이 같은 키를 읽는다. */
export const FORMAT_FIELDS: Record<FormatSlug, { key: string; label: string; long?: boolean; placeholder?: string }[]> = {
  image: [
    { key: 'photographer', label: 'Photographer' },
    { key: 'year', label: 'Year', placeholder: '2024' },
  ],
  text: [
    { key: 'author', label: 'Author' },
    { key: 'publication', label: 'Published in' },
    { key: 'body', label: 'Body (인용·발췌)', long: true },
  ],
  website: [
    { key: 'url', label: 'URL', placeholder: 'https://' },
    { key: 'site_name', label: 'Site name' },
  ],
  book: [
    { key: 'author', label: 'Author' },
    { key: 'publisher', label: 'Publisher' },
    { key: 'year', label: 'Year' },
    { key: 'isbn', label: 'ISBN' },
    { key: 'pages', label: 'Pages' },
  ],
  object: [
    { key: 'brand', label: 'Brand' },
    { key: 'maker', label: 'Maker / Designer' },
    { key: 'material', label: 'Material' },
    { key: 'year', label: 'Year' },
  ],
  space: [
    { key: 'architect', label: 'Architect' },
    { key: 'location', label: 'Location' },
    { key: 'year', label: 'Year' },
  ],
};
