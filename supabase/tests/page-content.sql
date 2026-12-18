-- Reader text checks (spec 6.1, MU-1): people read only their own page
-- content and can't write it; the background worker writes it.
-- Runs after privacy.sql, which adds people A and B and A's bookmarks.

reset role;
set role service_role;
insert into public.page_content (owner_id, bookmark_id, reader_key, snippet, word_count)
select owner_id, id, owner_id || '/reader/' || id || '/reader.json', 'Feed it weekly', 900
from public.bookmarks where owner_id = '00000000-0000-0000-0000-00000000000a'
order by saved_at limit 1;

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
do $$
declare n integer;
begin
  if (select count(*) from public.page_content) <> 1 then raise exception 'A can''t see A''s page content'; end if;
  with u as (update public.page_content set snippet = 'changed' returning 1) select count(*) into n from u;
  if n <> 0 then raise exception 'People should not change page content; only the worker does'; end if;
  begin
    insert into public.page_content (bookmark_id, snippet)
    select id, 'mine' from public.bookmarks limit 1;
    raise exception 'People should not add page content; only the worker does';
  exception when insufficient_privilege then null;
  end;
end $$;

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
do $$
begin
  if (select count(*) from public.page_content) <> 0 then raise exception 'B can see A''s page content'; end if;
end $$;

reset role;
do $$ begin perform set_config('request.jwt.claims', '', false); end $$;
\echo 'All page content checks passed'
