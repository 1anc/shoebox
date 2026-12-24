-- Trash checks (spec 4.5, CLAUDE.md product rule 3, MU-1). Runs after
-- categories.sql, which left people A and B with some rows.
-- Each check raises an error when it fails, which stops the run.

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;

insert into public.bookmarks (id, url, normalized_url, saved_via) values
  ('00000000-0000-0000-0000-0000000000d1', 'https://t.example/1', 't.example/1', 'web'),
  ('00000000-0000-0000-0000-0000000000d2', 'https://t.example/2', 't.example/2', 'web'),
  ('00000000-0000-0000-0000-0000000000d3', 'https://t.example/3', 't.example/3', 'web');
insert into public.categories (id, name) values ('00000000-0000-0000-0000-0000000000e1', 'Trash test');
insert into public.categories (id, name, parent_id) values
  ('00000000-0000-0000-0000-0000000000e2', 'Trash child', '00000000-0000-0000-0000-0000000000e1');
insert into public.bookmark_categories (bookmark_id, category_id) values
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e2');

do $$
declare n integer;
begin
  -- A live bookmark or category can't be removed for good.
  with d as (delete from public.bookmarks where id = '00000000-0000-0000-0000-0000000000d1' returning 1)
  select count(*) into n from d;
  if n <> 0 then raise exception 'A live bookmark was hard-deleted'; end if;
  if public.delete_category_forever('00000000-0000-0000-0000-0000000000e1', now()) <> 0 then
    raise exception 'A live category was hard-deleted';
  end if;

  -- Once in Trash, its owner can delete a bookmark forever.
  update public.bookmarks set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000d1';
  with d as (delete from public.bookmarks where id = '00000000-0000-0000-0000-0000000000d1' returning 1)
  select count(*) into n from d;
  if n <> 1 then raise exception 'A trashed bookmark could not be deleted forever'; end if;

  -- A trashed category goes for good with its subcategory and links; the
  -- bookmark itself stays and is back in the Inbox.
  perform public.trash_category('00000000-0000-0000-0000-0000000000e1');
  -- Not with another time than its own (it was restored and trashed again since).
  if public.delete_category_forever('00000000-0000-0000-0000-0000000000e1', now() - interval '1 second') <> 0
     or public.delete_category_forever('00000000-0000-0000-0000-0000000000e1', null) <> 0 then
    raise exception 'A category trashed again was deleted with its old time';
  end if;
  if public.delete_category_forever('00000000-0000-0000-0000-0000000000e1',
    (select deleted_at from public.categories where id = '00000000-0000-0000-0000-0000000000e1')) <> 2 then
    raise exception 'Delete forever should remove the category and its subcategory';
  end if;
  if exists (select 1 from public.bookmark_categories where bookmark_id = '00000000-0000-0000-0000-0000000000d2') then
    raise exception 'Links to a deleted category stayed';
  end if;
  if not exists (select 1 from public.inbox_bookmarks where id = '00000000-0000-0000-0000-0000000000d2') then
    raise exception 'A bookmark whose only category was deleted should be in the Inbox';
  end if;
end $$;

-- Empty Trash, with something of A's in Trash that B must not reach.
insert into public.categories (id, name) values ('00000000-0000-0000-0000-0000000000e3', 'Old stuff');
insert into public.categories (id, name, parent_id) values
  ('00000000-0000-0000-0000-0000000000e4', 'Older', '00000000-0000-0000-0000-0000000000e3');
insert into public.categories (id, name, parent_id) values
  ('00000000-0000-0000-0000-0000000000e5', 'Oldest', '00000000-0000-0000-0000-0000000000e4');
do $$ begin perform public.trash_category('00000000-0000-0000-0000-0000000000e3'); end $$;
update public.bookmarks set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000d3';

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
do $$
declare n integer;
begin
  perform public.empty_trash('infinity');
  if public.delete_category_forever('00000000-0000-0000-0000-0000000000e3', now()) <> 0 then
    raise exception 'B deleted A''s category forever';
  end if;
  with d as (delete from public.bookmarks returning 1) select count(*) into n from d;
  if n <> 0 then raise exception 'B deleted a bookmark it should not'; end if;
end $$;

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
do $$
declare r record; live integer; trashed integer; trashed_cats integer;
begin
  select count(*) into live from public.bookmarks where deleted_at is null;
  -- Earlier checks (activity.sql, ai-suggestions.sql) may have left other
  -- bookmarks and categories in Trash.
  select count(*) into trashed from public.bookmarks where deleted_at is not null;
  select count(*) into trashed_cats from public.categories where deleted_at is not null;
  select * into r from public.empty_trash((select greatest(
    (select max(deleted_at) from public.bookmarks), (select max(deleted_at) from public.categories))));
  if r.bookmarks <> trashed or r.categories <> trashed_cats then
    raise exception 'Empty Trash removed % bookmarks and % categories, expected % and %',
      r.bookmarks, r.categories, trashed, trashed_cats;
  end if;
  if (select count(*) from public.bookmarks where deleted_at is not null) <> 0
     or (select count(*) from public.categories where deleted_at is not null) <> 0 then
    raise exception 'Something stayed in Trash';
  end if;
  if (select count(*) from public.bookmarks) <> live then
    raise exception 'Empty Trash removed a live bookmark';
  end if;
end $$;

-- Empty Trash keeps what went to Trash after the newest item on the screen,
-- even by a millionth of a second (Issue #175).
insert into public.bookmarks (id, url, normalized_url, saved_via, deleted_at) values
  ('00000000-0000-0000-0000-0000001750f1', 'https://t.example/f1', 't.example/f1', 'web', '2026-12-24 03:00:00.000001+00'),
  ('00000000-0000-0000-0000-0000001750f2', 'https://t.example/f2', 't.example/f2', 'web', '2026-12-24 03:00:00.000002+00');
insert into public.categories (id, name) values
  ('00000000-0000-0000-0000-0000001750f3', 'Parent trashed later'),
  ('00000000-0000-0000-0000-0000001750f5', 'Trashed later');
insert into public.categories (id, name, parent_id) values
  ('00000000-0000-0000-0000-0000001750f4', 'Child trashed on its own', '00000000-0000-0000-0000-0000001750f3');
update public.categories set deleted_at = '2026-12-24 03:00:00.000001+00' where id = '00000000-0000-0000-0000-0000001750f4';
update public.categories set deleted_at = '2026-12-24 03:00:00.000002+00'
  where id in ('00000000-0000-0000-0000-0000001750f3', '00000000-0000-0000-0000-0000001750f5');
do $$
declare r record; kept text;
begin
  select * into r from public.empty_trash(null);
  if r.bookmarks <> 0 or r.categories <> 0 then raise exception 'Empty Trash without a time deleted something'; end if;

  -- Delete forever covers one row: the subcategory trashed on its own has its
  -- own row, so it stays in Trash.
  if public.delete_category_forever('00000000-0000-0000-0000-0000001750f3', '2026-12-24 03:00:00.000002+00') <> 1 then
    raise exception 'Delete forever should remove just the parent';
  end if;
  if not exists (select 1 from public.categories where id = '00000000-0000-0000-0000-0000001750f4'
                    and parent_id is null and deleted_at is not null) then
    raise exception 'Delete forever took a subcategory with its own row in Trash';
  end if;

  select * into r from public.empty_trash('2026-12-24 03:00:00.000001+00');
  if r.bookmarks <> 1 or r.categories <> 1 then
    raise exception 'Empty Trash removed % bookmarks and % categories, expected 1 and 1', r.bookmarks, r.categories;
  end if;
  select string_agg(right(id::text, 2), ' ' order by id) into kept from (
    select id from public.bookmarks where deleted_at is not null
    union all select id from public.categories where deleted_at is not null) t;
  if kept is distinct from 'f2 f5' then raise exception 'Empty Trash kept %, expected f2 f5', kept; end if;
  perform public.empty_trash('infinity');
end $$;

-- The database writes when a bookmark went to Trash, whatever time the app
-- sends: a server with a slow clock can't make a newer item look older.
do $$
declare before timestamptz := clock_timestamp(); at timestamptz;
begin
  insert into public.bookmarks (id, url, normalized_url, saved_via) values
    ('00000000-0000-0000-0000-0000001750f6', 'https://t.example/f6', 't.example/f6', 'web');
  update public.bookmarks set deleted_at = '2020-01-01' where id = '00000000-0000-0000-0000-0000001750f6';
  select deleted_at into at from public.bookmarks where id = '00000000-0000-0000-0000-0000001750f6';
  if at not between before and clock_timestamp() then
    raise exception 'Trash time % came from the app, not the database', at;
  end if;
  perform public.empty_trash(before);
  if not exists (select 1 from public.bookmarks where id = '00000000-0000-0000-0000-0000001750f6') then
    raise exception 'Empty Trash removed a bookmark trashed after it was confirmed';
  end if;
  -- Restore still works.
  update public.bookmarks set deleted_at = null where id = '00000000-0000-0000-0000-0000001750f6';
  if (select deleted_at from public.bookmarks where id = '00000000-0000-0000-0000-0000001750f6') is not null then
    raise exception 'A bookmark could not be restored';
  end if;
end $$;

reset role;

-- The forms without a time are gone, so an older page can't delete too much.
do $$ begin
  if to_regprocedure('public.empty_trash()') is not null
     or to_regprocedure('public.delete_category_forever(uuid)') is not null then
    raise exception 'An Empty Trash or Delete forever without a time still exists';
  end if;
end $$;
\echo 'All Trash checks passed'
