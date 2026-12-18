-- Privacy and job-queue checks for the database (MU-1, SAVE-10, SAVE-4).
-- Each check raises an error when it fails, which stops the run.

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- Every table in public must have Row Level Security switched on.
do $$
declare missing text;
begin
  select string_agg(relname, ', ') into missing
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if missing is not null then
    raise exception 'Tables without Row Level Security: %', missing;
  end if;
end $$;

-- Person A saves a bookmark and queues a job.
set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
insert into public.bookmarks (url, original_url, normalized_url, title, saved_via, client_save_id)
values ('https://example.com/sourdough', 'https://example.com/sourdough?utm_source=x',
        'example.com/sourdough', 'Sourdough starter guide', 'web', 'save-1');
insert into public.jobs (type, bookmark_id)
select 'fetch_details', id from public.bookmarks;

do $$
begin
  if (select count(*) from public.search_bookmarks('sourd')) <> 1 then
    raise exception 'A prefix search should find the bookmark';
  end if;
end $$;

-- SAVE-10: the same save sent twice is refused by the database.
do $$
begin
  begin
    insert into public.bookmarks (url, normalized_url, saved_via, client_save_id)
    values ('https://example.com/other', 'example.com/other', 'web', 'save-1');
    raise exception 'A repeated client_save_id was accepted';
  exception when unique_violation then null;
  end;
  -- SAVE-4: a second live bookmark for the same link is refused too.
  begin
    insert into public.bookmarks (url, normalized_url, saved_via)
    values ('https://example.com/sourdough', 'example.com/sourdough', 'web');
    raise exception 'A duplicate link was accepted';
  exception when unique_violation then null;
  end;
end $$;

-- People cannot delete outright: bookmarks go to Trash instead.
do $$
declare n integer;
begin
  with d as (delete from public.bookmarks returning 1) select count(*) into n from d;
  if n <> 0 then raise exception 'A bookmark was hard-deleted'; end if;
end $$;

-- Person B sees, searches and changes nothing of A's (MU-1).
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
do $$
declare n integer;
begin
  if (select count(*) from public.bookmarks) <> 0 then raise exception 'B can see A''s bookmarks'; end if;
  if (select count(*) from public.jobs) <> 0 then raise exception 'B can see A''s jobs'; end if;
  if (select count(*) from public.search_bookmarks('sourdough')) <> 0 then
    raise exception 'B can search A''s bookmarks';
  end if;
  with u as (update public.bookmarks set title = 'taken' returning 1) select count(*) into n from u;
  if n <> 0 then raise exception 'B changed A''s bookmark'; end if;
  begin
    insert into public.bookmarks (owner_id, saved_via)
    values ('00000000-0000-0000-0000-00000000000a', 'web');
    raise exception 'B saved a bookmark as A';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.claim_jobs(5);
    raise exception 'B could claim jobs';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Signed out: nothing at all.
do $$ begin perform set_config('request.jwt.claims', '', false); end $$;
set role anon;
do $$
begin
  if (select count(*) from public.bookmarks) <> 0 then raise exception 'Signed-out visitors can see bookmarks'; end if;
end $$;

-- The worker claims A's job once, and a second claim gets nothing.
reset role;
set role service_role;
do $$
begin
  if (select count(*) from public.claim_jobs(5)) <> 1 then raise exception 'The worker could not claim the job'; end if;
  if (select count(*) from public.claim_jobs(5)) <> 0 then raise exception 'A job was claimed twice'; end if;
end $$;

reset role;
\echo 'All database checks passed'
