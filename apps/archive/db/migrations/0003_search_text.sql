-- 검색용 문자열(search_text)을 제목·설명·태그·주제·제작자·출처로 다시 만든다. 앱이 자료를 저장할 때마다 호출한다.
create or replace function archive_refresh_search(p_id uuid) returns void
language sql as $$
  update archives a set search_text = lower(concat_ws(' ',
    a.title,
    a.description,
    a.content->>'author', a.content->>'publisher', a.content->>'brand', a.content->>'maker',
    a.content->>'architect', a.content->>'location', a.content->>'photographer', a.content->>'site_name',
    (select string_agg(t.name || ' ' || t.slug, ' ') from archive_tags x join tags t on t.id = x.tag_id where x.archive_id = a.id),
    (select string_agg(s.name || ' ' || s.slug, ' ') from archive_subjects x join subjects s on s.id = x.subject_id where x.archive_id = a.id),
    (select string_agg(c.name, ' ') from archive_creators x join creators c on c.id = x.creator_id where x.archive_id = a.id),
    (select sr.source_title || ' ' || coalesce(sr.creator_credit, '') from source_records sr where sr.archive_id = a.id limit 1)
  )), updated_at = a.updated_at
  where a.id = p_id;
$$;
revoke all on function archive_refresh_search(uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function archive_refresh_search(uuid) from anon, authenticated';
  end if;
end $$;
