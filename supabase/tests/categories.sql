-- Category checks (spec 2.4 and 4.1, MU-1). Runs after privacy.sql, which
-- created people A and B and one bookmark for A.
-- Each check raises an error when it fails, which stops the run.

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;

-- A builds Food › Recipes › Bread, the deepest allowed, plus Travel.
insert into public.categories (id, name) values
  ('00000000-0000-0000-0000-0000000000f1', 'Food'),
  ('00000000-0000-0000-0000-0000000000f4', 'Travel');
insert into public.categories (id, name, parent_id) values
  ('00000000-0000-0000-0000-0000000000f2', 'Recipes', '00000000-0000-0000-0000-0000000000f1');
insert into public.categories (id, name, parent_id) values
  ('00000000-0000-0000-0000-0000000000f3', 'Bread', '00000000-0000-0000-0000-0000000000f2');

-- Helper: the block must fail with the given error code.
create function pg_temp.refused(statement text, code text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Should have been refused: %', statement;
exception when others then
  if sqlstate <> code then raise; end if;
end $$;

do $$
begin
  -- At most 3 levels: nothing goes inside Bread.
  perform pg_temp.refused(
    $q$insert into public.categories (name, parent_id) values ('Rye', '00000000-0000-0000-0000-0000000000f3')$q$,
    '23514');
  -- Moving Food (3 levels) inside Travel would make 4.
  perform pg_temp.refused(
    $q$update public.categories set parent_id = '00000000-0000-0000-0000-0000000000f4' where id = '00000000-0000-0000-0000-0000000000f1'$q$,
    '23514');
  -- A category can't go inside itself or inside something it holds.
  perform pg_temp.refused(
    $q$update public.categories set parent_id = '00000000-0000-0000-0000-0000000000f3' where id = '00000000-0000-0000-0000-0000000000f1'$q$,
    '23514');
  perform pg_temp.refused(
    $q$update public.categories set parent_id = id where id = '00000000-0000-0000-0000-0000000000f4'$q$,
    '23514');
  -- Names are unique among siblings, ignoring capitals and spaces...
  perform pg_temp.refused($q$insert into public.categories (name) values (' food ')$q$, '23505');
  -- ...and a name can't be empty.
  perform pg_temp.refused($q$insert into public.categories (name) values ('  ')$q$, '23514');
  -- Icons are Lucide names only: no emoji (spec 4.2).
  perform pg_temp.refused($q$insert into public.categories (name, icon) values ('Paris', '🐻')$q$, '23514');
  -- Categories go to Trash; nobody can delete one outright.
end $$;
do $$
declare n integer;
begin
  with d as (delete from public.categories returning 1) select count(*) into n from d;
  if n <> 0 then raise exception 'A category was hard-deleted'; end if;
end $$;

-- The same name in another place is fine: Travel › Food.
insert into public.categories (name, parent_id) values ('Food', '00000000-0000-0000-0000-0000000000f4');

-- Moving Bread up to the top level is fine.
update public.categories set parent_id = null where id = '00000000-0000-0000-0000-0000000000f3';
update public.categories set parent_id = '00000000-0000-0000-0000-0000000000f2'
  where id = '00000000-0000-0000-0000-0000000000f3';

-- Inbox (spec 2.4): no category = Inbox; adding one takes it out.
do $$
begin
  if (select count(*) from public.inbox_bookmarks) <> 1 then
    raise exception 'A bookmark with no category should be in the Inbox';
  end if;
end $$;
insert into public.bookmark_categories (bookmark_id, category_id)
select id, '00000000-0000-0000-0000-0000000000f3' from public.bookmarks;
do $$
begin
  if (select count(*) from public.inbox_bookmarks) <> 0 then
    raise exception 'A bookmark in a category should leave the Inbox';
  end if;
  if (select added_by from public.bookmark_categories) <> 'user' then
    raise exception 'A link the owner adds should say the owner added it';
  end if;
end $$;

-- Trash: moving Food to Trash takes Recipes and Bread with it, and the
-- bookmark (only in Bread) goes back to the Inbox. Its link is kept.
do $$
begin
  if public.trash_category('00000000-0000-0000-0000-0000000000f1') <> 3 then
    raise exception 'Trashing Food should trash its 2 subcategories too';
  end if;
  if (select count(*) from public.inbox_bookmarks) <> 1 then
    raise exception 'A bookmark whose only category is in Trash should be in the Inbox';
  end if;
  if (select count(*) from public.bookmark_categories where deleted_at is null) <> 1 then
    raise exception 'Trashing a category should keep its bookmark links';
  end if;
  -- Nothing new goes inside a category in Trash.
  perform pg_temp.refused(
    $q$insert into public.categories (name, parent_id) values ('Cakes', '00000000-0000-0000-0000-0000000000f2')$q$,
    '23514');
  -- Restoring Food brings back all three, and the bookmark leaves the Inbox.
  if public.restore_category('00000000-0000-0000-0000-0000000000f1') <> 3 then
    raise exception 'Restoring Food should bring back its subcategories';
  end if;
  if (select count(*) from public.categories where deleted_at is not null) <> 0 then
    raise exception 'Some categories stayed in Trash';
  end if;
  if (select count(*) from public.inbox_bookmarks) <> 0 then
    raise exception 'A restored category should take its bookmarks out of the Inbox';
  end if;
end $$;

-- A subcategory restored while its parent is in Trash comes back at the top.
do $$
begin
  perform public.trash_category('00000000-0000-0000-0000-0000000000f3');
  perform public.trash_category('00000000-0000-0000-0000-0000000000f1');
  perform public.restore_category('00000000-0000-0000-0000-0000000000f3');
  if (select parent_id from public.categories where id = '00000000-0000-0000-0000-0000000000f3') is not null then
    raise exception 'Bread should come back at the top level while Food is in Trash';
  end if;
  -- Restoring Food later brings back Recipes, but not Bread a second time.
  if public.restore_category('00000000-0000-0000-0000-0000000000f1') <> 2 then
    raise exception 'Food should come back with Recipes only';
  end if;
end $$;

-- Taking a bookmark out of a category, then putting it back, reuses the row.
update public.bookmark_categories set deleted_at = now();
do $$
begin
  if (select count(*) from public.inbox_bookmarks) <> 1 then
    raise exception 'A bookmark taken out of its only category should be in the Inbox';
  end if;
end $$;
insert into public.bookmark_categories (bookmark_id, category_id)
select id, '00000000-0000-0000-0000-0000000000f3' from public.bookmarks
on conflict (bookmark_id, category_id) do update set deleted_at = null;
do $$
begin
  if (select count(*) from public.bookmark_categories) <> 1 then
    raise exception 'Putting a bookmark back should reuse its row';
  end if;
end $$;

-- Opening Food shows the bookmark in Food › Recipes › Bread, counted once.
insert into public.bookmark_categories (bookmark_id, category_id)
select id, '00000000-0000-0000-0000-0000000000f2' from public.bookmarks;
do $$
begin
  if (select count(*) from public.bookmarks_in_category('00000000-0000-0000-0000-0000000000f1')) <> 1 then
    raise exception 'A category should show the bookmarks in its subcategories, once';
  end if;
  if (select bookmarks from public.category_counts()
      where category_id = '00000000-0000-0000-0000-0000000000f1') <> 1 then
    raise exception 'Food should count its one bookmark once';
  end if;
  if (select count(*) from public.bookmarks_in_category('00000000-0000-0000-0000-0000000000f4')) <> 0 then
    raise exception 'Travel holds no bookmarks';
  end if;
  -- Recent sort: a category used for a bookmark is newer than when it was made.
  if (select last_used from public.category_last_used()
      where category_id = '00000000-0000-0000-0000-0000000000f3')
     < (select created_at from public.categories where id = '00000000-0000-0000-0000-0000000000f3') then
    raise exception 'Last used should never be before the category was made';
  end if;
  if (select count(*) from public.category_last_used()) <> (select count(*) from public.categories where deleted_at is null) then
    raise exception 'Every live category should have a last-used time';
  end if;
end $$;

-- Person B sees and changes nothing of A's (MU-1).
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
insert into public.bookmarks (url, normalized_url, saved_via) values ('https://b.example', 'b.example', 'web');
do $$
declare n integer;
begin
  if (select count(*) from public.categories) <> 0 then raise exception 'B can see A''s categories'; end if;
  if (select count(*) from public.bookmark_categories) <> 0 then raise exception 'B can see A''s links'; end if;
  if (select count(*) from public.inbox_bookmarks) <> 1 then raise exception 'B''s Inbox should hold only B''s bookmark'; end if;
  if (select count(*) from public.category_counts()) <> 0 then raise exception 'B can count A''s categories'; end if;
  if (select count(*) from public.category_last_used()) <> 0 then raise exception 'B can see when A used categories'; end if;
  if (select count(*) from public.bookmarks_in_category('00000000-0000-0000-0000-0000000000f1')) <> 0 then
    raise exception 'B can open A''s category';
  end if;
  with u as (update public.categories set name = 'taken' returning 1) select count(*) into n from u;
  if n <> 0 then raise exception 'B renamed A''s category'; end if;
  if public.trash_category('00000000-0000-0000-0000-0000000000f1') <> 0 then
    raise exception 'B trashed A''s category';
  end if;
  -- B can't put a bookmark in A's category, or a category inside A's.
  perform pg_temp.refused(
    $q$insert into public.bookmark_categories (bookmark_id, category_id)
       select id, '00000000-0000-0000-0000-0000000000f1' from public.bookmarks$q$,
    '23503');
  perform pg_temp.refused(
    $q$insert into public.categories (name, parent_id) values ('Mine', '00000000-0000-0000-0000-0000000000f1')$q$,
    '23503');
end $$;

reset role;
\echo 'All category checks passed'
