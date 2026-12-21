-- Media file checks (spec 3, MU-1): people read only their own kept
-- pictures, can't write them (the server does), and each picture is kept
-- once per bookmark. Runs after privacy.sql, which adds people A and B and
-- A's bookmarks.

reset role;
set role service_role;
insert into public.media_files (owner_id, bookmark_id, kind, storage_key, original_url, position, mime_type, size)
select owner_id, id, 'reddit-image', owner_id || '/reddit/' || id || '/image-1.jpg',
  'https://i.redd.it/loaf.jpg', 1, 'image/jpeg', 1234
from public.bookmarks where owner_id = '00000000-0000-0000-0000-00000000000a'
order by saved_at limit 1;
do $$
begin
  begin
    insert into public.media_files (owner_id, bookmark_id, kind, storage_key, original_url, position, mime_type, size)
    select owner_id, bookmark_id, kind, storage_key, original_url, 2, mime_type, size from public.media_files;
    raise exception 'The same picture was kept twice for one bookmark';
  exception when unique_violation then null;
  end;
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
do $$
declare n integer;
begin
  if (select count(*) from public.media_files) <> 1 then raise exception 'A can''t see A''s pictures'; end if;
  with u as (delete from public.media_files returning 1) select count(*) into n from u;
  if n <> 0 then raise exception 'People should not delete kept pictures; only the server does'; end if;
  begin
    insert into public.media_files (bookmark_id, kind, storage_key, original_url, position, mime_type, size)
    select id, 'reddit-image', 'x', 'https://i.redd.it/x.jpg', 1, 'image/jpeg', 1 from public.bookmarks limit 1;
    raise exception 'People should not add pictures; only the server does';
  exception when insufficient_privilege then null;
  end;
end $$;

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
do $$
begin
  if (select count(*) from public.media_files) <> 0 then raise exception 'B can see A''s pictures'; end if;
end $$;

reset role;
do $$ begin perform set_config('request.jwt.claims', '', false); end $$;
\echo 'All media file checks passed'
