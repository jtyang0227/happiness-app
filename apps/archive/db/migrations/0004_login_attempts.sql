-- 로그인 실패 제한을 DB에 둔다(Vercel 서버리스는 요청마다 인스턴스가 달라 메모리 카운터가 공유되지 않음).
-- key = sha256(IP | 이메일) — 원문 이메일·IP는 저장하지 않는다.
create table if not exists login_attempts (
  key        text primary key,
  n          integer not null default 0,
  until      timestamptz not null
);
create index if not exists idx_login_attempts_until on login_attempts (until);

alter table login_attempts enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table login_attempts from anon, authenticated';
  end if;
end $$;
