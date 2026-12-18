-- Raindrop import checks (spec 8.0, 8.1: IMP-2, IMP-5, IMP-6, MU-1). Runs
-- after categories.sql: A has the bookmark "example.com/sourdough" and the
-- categories Food › Recipes › Bread and Travel › Food.
-- Each check raises an error when it fails, which stops the run.

create function pg_temp.refused(statement text, code text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Should have been refused: %', statement;
exception when others then
  if sqlstate <> code then raise; end if;
end $$;

-- A row as the app uploads it (packages/core/src/import/raindrop.ts).
create function pg_temp.row(n integer, link text, path text[], note text default '',
  action text default 'import', rid text default null)
returns jsonb language sql as $$
  select jsonb_build_object(
    'row', n, 'raindrop_id', coalesce(rid, 'r' || n), 'action', action,
    'reason', case when action = 'skip' then 'No link' end,
    'url', 'https://' || link, 'original_url', 'https://' || link, 'normalized_url', link,
    'title', 'Title ' || n, 'description', 'Excerpt ' || n, 'note', note, 'type', 'other',
    'site_name', split_part(link, '/', 1), 'saved_at', '2023-01-0' || n || 'T10:00:00.000Z',
    'category', to_jsonb(path)
  )
$$;

-- A uploads an import: a new link in a new 2-level category, a new link in
-- the existing Food › Recipes, the sourdough link they already have, and a
-- row the plan skipped.
set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
do $$
begin
  if (select count(*) from public.import_already_saved(array['example.com/sourdough', 'new.example/x'], array['zzz'])) <> 1 then
    raise exception 'The dry run should find the one link A already has';
  end if;
end $$;
create temp table counts_before as
  select (select count(*) from public.bookmarks) as bookmarks,
         (select count(*) from public.categories) as categories,
         (select count(*) from public.bookmark_categories) as links,
         (select note from public.bookmarks where normalized_url = 'example.com/sourdough') as note,
         (select saved_at from public.bookmarks where normalized_url = 'example.com/sourdough') as saved_at,
         (select saved_via from public.bookmarks where normalized_url = 'example.com/sourdough') as saved_via,
         (select count(*) from public.activity_events) as events;

insert into public.imports (id, source, row_count) values
  ('20000000-0000-0000-0000-000000000001', 'raindrop_csv', 4);
insert into public.import_items (import_id, row_number, raw_row, planned)
select '20000000-0000-0000-0000-000000000001', n, '{}', p from (values
  (1, pg_temp.row(1, 'new.example/one', array['Imported', 'Sub'])),
  (2, pg_temp.row(2, 'new.example/two', array['food', 'Recipes'])),
  (3, pg_temp.row(3, 'example.com/sourdough', array['Imported'], 'From Raindrop')),
  (4, pg_temp.row(4, '', array[]::text[], '', 'skip'))
) as r(n, p);
update public.imports set status = 'queued' where id = '20000000-0000-0000-0000-000000000001';

-- Signed-in people can't run the import step themselves; only the worker can.
do $$
begin
  perform pg_temp.refused(
    $q$select public.import_raindrop_batch('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000001', 10)$q$,
    '42501');
end $$;

-- B can't add rows to A's import, see it, or undo it (MU-1).
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
do $$
begin
  perform pg_temp.refused(
    $q$insert into public.import_items (import_id, row_number, raw_row, planned)
       values ('20000000-0000-0000-0000-000000000001', 9, '{}', '{}')$q$,
    '42501');
  if (select count(*) from public.imports) <> 0 then raise exception 'B can see A''s import'; end if;
  if (select count(*) from public.import_items) <> 0 then raise exception 'B can see A''s import rows'; end if;
  perform pg_temp.refused($q$select public.undo_import('20000000-0000-0000-0000-000000000001')$q$, '42501');
  -- The dry run's "already saved" check only sees one's own bookmarks.
  if (select count(*) from public.import_already_saved(array['example.com/sourdough'], array[]::text[])) <> 0 then
    raise exception 'B''s dry run can see A''s bookmarks';
  end if;
end $$;

-- The worker, for the wrong owner, is refused.
set role service_role;
do $$
begin
  perform pg_temp.refused(
    $q$select public.import_raindrop_batch('00000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-000000000001', 10)$q$,
    '42501');
  -- In batches: 2 rows, then the rest.
  if public.import_raindrop_batch('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000001', 2) <> 2 then
    raise exception 'The first batch should leave 2 rows waiting';
  end if;
  if public.import_raindrop_batch('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000001', 2) <> 0 then
    raise exception 'The second batch should finish the import';
  end if;
end $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
do $$
declare r jsonb;
begin
  -- IMP-5: every row has exactly one outcome, and they add up.
  select result into r from public.imports where id = '20000000-0000-0000-0000-000000000001';
  if r <> '{"rows": 4, "merged": 1, "skipped": 1, "imported": 2}'::jsonb then
    raise exception 'Unexpected result %', r;
  end if;
  if exists (select 1 from public.import_items where outcome is null) then
    raise exception 'A row has no outcome';
  end if;
  if (select reason from public.import_items where row_number = 4) <> 'No link' then
    raise exception 'A skip should keep its reason';
  end if;
  -- New bookmarks keep the file's saved date and come in as "import".
  if not exists (
    select 1 from public.bookmarks
    where normalized_url = 'new.example/one' and saved_via = 'import'
      and saved_at = '2023-01-01T10:00:00Z' and raindrop_id = 'r1' and description = 'Excerpt 1'
  ) then raise exception 'The new bookmark is wrong'; end if;
  -- An existing category is reused (ignoring capitals); a missing one is made.
  if (select count(*) from public.categories where name ilike 'food' and parent_id is null) <> 1 then
    raise exception 'Food was made twice';
  end if;
  if (select count(*) from public.categories where name in ('Imported', 'Sub') and origin = 'import') <> 2 then
    raise exception 'Imported › Sub should have been made';
  end if;
  if (select count(*) from public.import_category_counts('20000000-0000-0000-0000-000000000001')) <> 3 then
    raise exception 'The count check should see 3 categories';
  end if;
  -- The merged bookmark keeps its categories, gains Imported, gets the note
  -- below its own, and the earlier saved date.
  if (select note from public.bookmarks where normalized_url = 'example.com/sourdough') <> 'From Raindrop' then
    raise exception 'The note should have been added';
  end if;
  if (select count(*) from public.bookmark_categories bc join public.bookmarks b on b.id = bc.bookmark_id
      where b.normalized_url = 'example.com/sourdough') <> 3 then
    raise exception 'The merged bookmark should be in Recipes, Bread and Imported';
  end if;
  if (select saved_at from public.bookmarks where normalized_url = 'example.com/sourdough') <> '2023-01-03T10:00:00Z' then
    raise exception 'The earlier saved date should be kept';
  end if;
  -- Save history: the Raindrop save is earlier, so the bookmark now counts as
  -- saved by the import, and the app's own later save becomes a 'saved' event.
  if (select saved_via from public.bookmarks where normalized_url = 'example.com/sourdough') <> 'import' then
    raise exception 'The merged bookmark should now show the import as its first save';
  end if;
  if (select count(*) from public.activity_events e join public.bookmarks b on b.id = e.bookmark_id
      where b.normalized_url = 'example.com/sourdough' and e.event = 'saved'
        and e.device = (select saved_via from counts_before)
        and e.at = (select saved_at from counts_before)) <> 1 then
    raise exception 'The later save should be in Save history once';
  end if;
end $$;

-- IMP-2: the same file again makes no new bookmarks or categories.
create temp table counts_after_first as
  select (select count(*) from public.bookmarks) as bookmarks,
         (select count(*) from public.categories) as categories;
insert into public.imports (id, source, row_count) values
  ('20000000-0000-0000-0000-000000000002', 'raindrop_csv', 3);
insert into public.import_items (import_id, row_number, raw_row, planned)
select '20000000-0000-0000-0000-000000000002', n, '{}', p from (values
  (1, pg_temp.row(1, 'new.example/one', array['Imported', 'Sub'])),
  (2, pg_temp.row(2, 'new.example/two-moved', array['food', 'Recipes'], '', 'import', 'r2')),
  (3, pg_temp.row(3, 'example.com/sourdough', array['Imported'], 'From Raindrop'))
) as r(n, p);
update public.imports set status = 'queued' where id = '20000000-0000-0000-0000-000000000002';
set role service_role;
do $$ begin perform public.import_raindrop_batch('00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000002', 100); end $$;
set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
do $$
begin
  if (select count(*) from public.bookmarks) <> (select bookmarks from counts_after_first)
     or (select count(*) from public.categories) <> (select categories from counts_after_first) then
    raise exception 'Running the import again made duplicates';
  end if;
  -- Row 2's link changed in Raindrop, but its Raindrop id matches.
  if (select result ->> 'merged' from public.imports where id = '20000000-0000-0000-0000-000000000002') <> '3' then
    raise exception 'Every row of the second run should merge';
  end if;
  if (select note from public.bookmarks where normalized_url = 'example.com/sourdough') <> 'From Raindrop' then
    raise exception 'The same note should not be added twice';
  end if;
  if (select count(*) from public.activity_events) <> (select events from counts_before) + 1 then
    raise exception 'Importing the same file again should not add to Save history';
  end if;
end $$;

-- IMP-6: undoing both imports, newest first, gives back exactly what was there.
do $$
begin
  -- The newer import must be undone first.
  perform pg_temp.refused($q$select public.undo_import('20000000-0000-0000-0000-000000000001')$q$, '55000');
  perform public.undo_import('20000000-0000-0000-0000-000000000002');
  perform public.undo_import('20000000-0000-0000-0000-000000000001');
end $$;
do $$
declare b record;
begin
  select * into b from counts_before;
  if (select count(*) from public.bookmarks) <> b.bookmarks then raise exception 'Undo left bookmarks'; end if;
  if (select count(*) from public.categories) <> b.categories then raise exception 'Undo left categories'; end if;
  if (select count(*) from public.bookmark_categories) <> b.links then raise exception 'Undo left category links'; end if;
  if (select note from public.bookmarks where normalized_url = 'example.com/sourdough') <> b.note
     or (select saved_at from public.bookmarks where normalized_url = 'example.com/sourdough') <> b.saved_at then
    raise exception 'Undo should put the merged bookmark back as it was';
  end if;
  if (select saved_via from public.bookmarks where normalized_url = 'example.com/sourdough') <> b.saved_via then
    raise exception 'Undo should put back how the bookmark was first saved';
  end if;
  if (select count(*) from public.activity_events) <> b.events then
    raise exception 'Undo should remove the Save history it added';
  end if;
  if (select status from public.imports where id = '20000000-0000-0000-0000-000000000001') <> 'undone' then
    raise exception 'The import should show as undone';
  end if;
  -- An import can be undone once.
  perform pg_temp.refused($q$select public.undo_import('20000000-0000-0000-0000-000000000001')$q$, '42501');
end $$;

reset role;
\echo 'All import checks passed'
