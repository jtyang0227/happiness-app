-- HAPPINESS Creative Archive — 초기 스키마 (Supabase PostgreSQL / 로컬 PostgreSQL 16 공용)
-- 앱은 서버에서만 DB에 접속한다(DATABASE_URL). 공개 키(anon)로 PostgREST를 통해 읽고 쓰지 못하도록
-- 모든 표에 RLS를 켜고 정책을 두지 않는다(0002_lockdown.sql). 공개/비공개 구분은 서버 쿼리가 강제한다.

create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

do $$ begin
  create type archive_status as enum ('draft', 'published', 'archived');
exception when duplicate_object then null; end $$;
do $$ begin
  create type user_role as enum ('admin', 'editor');
exception when duplicate_object then null; end $$;
do $$ begin
  create type permission_status as enum ('unknown', 'permitted', 'fair_use', 'requested', 'denied');
exception when duplicate_object then null; end $$;
do $$ begin
  create type import_status as enum ('pending', 'fetched', 'failed', 'approved', 'rejected');
exception when duplicate_object then null; end $$;

create table if not exists profiles (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique,
  display_name  text not null,
  role          user_role not null default 'editor',
  password_hash text not null,
  disabled      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists formats (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  sort_order int not null default 0
);

create table if not exists subjects (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique
);

create table if not exists tags (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  slug        text not null unique,
  description text
);

create table if not exists creators (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  description text,
  website     text,
  social_url  text
);

create table if not exists archives (
  id                    uuid primary key default gen_random_uuid(),
  archive_no            bigint generated always as identity unique,
  title                 text not null check (char_length(title) between 1 and 200),
  slug                  text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description           text,
  content               jsonb not null default '{}'::jsonb,
  format_id             uuid not null references formats(id),
  source_url            text,
  source_url_normalized text unique,
  status                archive_status not null default 'draft',
  is_featured           boolean not null default false,
  is_sample             boolean not null default false,
  search_text           text not null default '',
  published_at          timestamptz,
  deleted_at            timestamptz,
  created_by            uuid references profiles(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists idx_archives_public on archives (status, published_at desc) where deleted_at is null;
create index if not exists idx_archives_format on archives (format_id);
create index if not exists idx_archives_featured on archives (is_featured) where is_featured;
create index if not exists idx_archives_search_trgm on archives using gin (search_text gin_trgm_ops);
create index if not exists idx_archives_fts on archives using gin (to_tsvector('simple', search_text));

create table if not exists archive_tags (
  archive_id uuid not null references archives(id) on delete cascade,
  tag_id     uuid not null references tags(id) on delete cascade,
  primary key (archive_id, tag_id)
);
create index if not exists idx_archive_tags_tag on archive_tags (tag_id);

create table if not exists archive_subjects (
  archive_id uuid not null references archives(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  primary key (archive_id, subject_id)
);
create index if not exists idx_archive_subjects_subject on archive_subjects (subject_id);

create table if not exists archive_creators (
  archive_id uuid not null references archives(id) on delete cascade,
  creator_id uuid not null references creators(id) on delete cascade,
  sort_order int not null default 0,
  primary key (archive_id, creator_id)
);
create index if not exists idx_archive_creators_creator on archive_creators (creator_id);

create table if not exists media_assets (
  id           uuid primary key default gen_random_uuid(),
  archive_id   uuid references archives(id) on delete set null,
  storage_path text not null,
  media_type   text not null,
  width        int,
  height       int,
  blur_data    text,
  alt_text     text,
  is_primary   boolean not null default false,
  sort_order   int not null default 0,
  created_by   uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists idx_media_archive on media_assets (archive_id, sort_order);
create unique index if not exists uq_media_primary on media_assets (archive_id) where is_primary;

create table if not exists collections (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description  text,
  cover_media_id uuid references media_assets(id) on delete set null,
  curator_id   uuid references profiles(id) on delete set null,
  curator_name text,
  status       archive_status not null default 'draft',
  sort_order   int not null default 0,
  is_sample    boolean not null default false,
  published_at timestamptz,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists collection_items (
  collection_id uuid not null references collections(id) on delete cascade,
  archive_id    uuid not null references archives(id) on delete cascade,
  sort_order    int not null default 0,
  primary key (collection_id, archive_id)
);
create index if not exists idx_collection_items_archive on collection_items (archive_id);

-- 출처는 자료를 지워도 남긴다(archive_id만 비운다).
create table if not exists source_records (
  id                uuid primary key default gen_random_uuid(),
  archive_id        uuid references archives(id) on delete set null,
  original_url      text,
  source_title      text,
  creator_credit    text,
  license_type      text,
  permission_status permission_status not null default 'unknown',
  attribution_text  text,
  imported_at       timestamptz,
  created_at        timestamptz not null default now()
);
create unique index if not exists uq_source_archive on source_records (archive_id) where archive_id is not null;

create table if not exists import_jobs (
  id                 uuid primary key default gen_random_uuid(),
  url                text not null,
  status             import_status not null default 'pending',
  extracted_metadata jsonb,
  error_message      text,
  archive_id         uuid references archives(id) on delete set null,
  created_by         uuid references profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists idx_import_jobs_created on import_jobs (created_at desc);

create table if not exists audit_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references profiles(id) on delete set null,
  action      text not null,
  target_type text not null,
  target_id   text,
  diff        jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists idx_audit_created on audit_logs (created_at desc);

create table if not exists settings (
  key   text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);
