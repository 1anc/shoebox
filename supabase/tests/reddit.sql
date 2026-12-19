-- Reddit post checks (spec 3, MU-1): people read only their own Reddit posts
-- and links mentioned, and can't write them; the server writes them.
-- Runs after privacy.sql, which adds people A and B and A's bookmarks.

reset role;
set role service_role;
insert into public.reddit_posts (owner_id, bookmark_id, reddit_id, title, captured_by)
select owner_id, id, 'abc123', 'My first loaf', 'extension'
from public.bookmarks where owner_id = '00000000-0000-0000-0000-00000000000a'
order by saved_at limit 1;
insert into public.mentioned_links (owner_id, bookmark_id, url, normalized_url)
select owner_id, bookmark_id, 'https://example.com/flour', 'example.com/flour'
from public.reddit_posts;

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
do $$
declare n integer;
begin
  if (select count(*) from public.reddit_posts) <> 1 then raise exception 'A can''t see A''s Reddit post'; end if;
  if (select count(*) from public.mentioned_links) <> 1 then raise exception 'A can''t see A''s links mentioned'; end if;
  with u as (update public.reddit_posts set title = 'changed' returning 1) select count(*) into n from u;
  if n <> 0 then raise exception 'People should not change Reddit posts; only the server does'; end if;
  with u as (delete from public.mentioned_links returning 1) select count(*) into n from u;
  if n <> 0 then raise exception 'People should not delete links mentioned; only the server does'; end if;
  begin
    insert into public.reddit_posts (bookmark_id, reddit_id, captured_by)
    select id, 'x', 'extension' from public.bookmarks limit 1;
    raise exception 'People should not add Reddit posts; only the server does';
  exception when insufficient_privilege then null;
  end;
end $$;

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
do $$
begin
  if (select count(*) from public.reddit_posts) <> 0 then raise exception 'B can see A''s Reddit post'; end if;
  if (select count(*) from public.mentioned_links) <> 0 then raise exception 'B can see A''s links mentioned'; end if;
end $$;

reset role;
do $$ begin perform set_config('request.jwt.claims', '', false); end $$;
\echo 'All Reddit post checks passed'
