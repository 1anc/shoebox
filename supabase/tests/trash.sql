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
  if public.delete_category_forever('00000000-0000-0000-0000-0000000000e1') <> 0 then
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
  if public.delete_category_forever('00000000-0000-0000-0000-0000000000e1') <> 2 then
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
  perform public.empty_trash();
  if public.delete_category_forever('00000000-0000-0000-0000-0000000000e3') <> 0 then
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
  select * into r from public.empty_trash();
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

reset role;
\echo 'All Trash checks passed'
