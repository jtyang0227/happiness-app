export const FORMAT_SLUGS = ['image', 'text', 'website', 'book', 'object', 'space'] as const;
export type FormatSlug = (typeof FORMAT_SLUGS)[number];

export type ArchiveStatus = 'draft' | 'published' | 'archived';
export type Role = 'admin' | 'editor';
export type PermissionStatus = 'unknown' | 'permitted' | 'fair_use' | 'requested' | 'denied';

export interface Media {
  id: string;
  url: string;
  width: number | null;
  height: number | null;
  blur: string | null;
  alt: string;
}

export interface ArchiveCard {
  id: string;
  no: number;
  title: string;
  slug: string;
  description: string | null;
  format: { name: string; slug: FormatSlug };
  creator: string | null;
  publishedAt: string | null;
  media: Media | null;
}

export interface Taxon { id: string; name: string; slug: string; count?: number }

export interface SourceInfo {
  originalUrl: string | null;
  sourceTitle: string | null;
  creatorCredit: string | null;
  licenseType: string | null;
  permissionStatus: PermissionStatus;
  attributionText: string | null;
}

export interface ArchiveDetail extends ArchiveCard {
  content: Record<string, string | undefined>;
  sourceUrl: string | null;
  status: ArchiveStatus;
  gallery: Media[];
  tags: Taxon[];
  subjects: Taxon[];
  creators: { name: string; slug: string; website: string | null }[];
  source: SourceInfo | null;
  collections: { title: string; slug: string }[];
}

export interface CollectionCard {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  curator: string | null;
  count: number;
  publishedAt: string | null;
  covers: Media[];
}

export type ViewMode = 'masonry' | 'editorial' | 'list';
export type SortMode = 'latest' | 'oldest' | 'title' | 'number';
