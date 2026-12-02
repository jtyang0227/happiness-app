-- 모든 표 RLS 켜기 + Supabase 공개 역할(anon, authenticated) 권한 회수.
-- 앱은 서버에서 표 소유자(postgres) 연결로만 접근하므로 영향이 없다. 로컬 PG에는 이 역할들이 없어 건너뛴다.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon, authenticated';
    execute 'revoke all on all sequences in schema public from anon, authenticated';
    execute 'alter default privileges in schema public revoke all on tables from anon, authenticated';
  end if;
end $$;
