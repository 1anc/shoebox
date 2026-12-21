-- The import's count check reads only its own import's rows (Issue #117).
-- With another, big import in the table, it used to be planned for "any
-- import" and read the whole import_items table: on staging that took 1-7 s
-- and sometimes hit the 8-second limit, so the check showed "0 now".

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000e117', 'speed-big'),
  ('00000000-0000-0000-0000-00000000e118', 'speed-small');

create function pg_temp.import_of(owner uuid, imp uuid, n integer) returns void
language plpgsql as $$
begin
  insert into public.imports (id, owner_id, source, row_count, status)
  values (imp, owner, 'raindrop_csv', n, 'queued');
  insert into public.import_items (owner_id, import_id, row_number, raw_row, planned)
  select owner, imp, i, '{}', jsonb_build_object(
    'row', i, 'raindrop_id', imp::text || i, 'action', 'import',
    'url', 'https://s' || i || '.example/' || imp, 'original_url', 'https://s' || i || '.example/' || imp,
    'normalized_url', 's' || i || '.example/' || imp, 'title', 'Title ' || i, 'description', '',
    'note', '', 'type', 'other', 'site_name', 'example', 'saved_at', '2023-01-01T10:00:00Z',
    'category', jsonb_build_array('Speed ' || (i % 7)))
  from generate_series(1, n) i;
  perform public.import_raindrop_batch(owner, imp, n);
end $$;

select pg_temp.import_of('00000000-0000-0000-0000-00000000e117', '00000000-0000-0000-0000-00000001e117', 6000);
-- As on staging: the table's statistics know only the big import.
analyze public.import_items;
select pg_temp.import_of('00000000-0000-0000-0000-00000000e118', '00000000-0000-0000-0000-00000001e118', 12);

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000e118"}', false); end $$;
do $$
declare
  counted integer;
begin
  select sum(bookmarks) into counted
  from public.import_category_counts('00000000-0000-0000-0000-00000001e118');
  if counted <> 12 then
    raise exception 'The count check should count the 12 imported bookmarks, got %', counted;
  end if;
end $$;
reset role;

-- It is planned for the one import asked for. Measured on staging
-- (2026-12-21): planned for "any import" it read the whole table, 1,232 ms;
-- planned for the one import, 2.8 ms. A plain Postgres here is too small to
-- show the difference reliably, so this checks the setting that makes it.
do $$
begin
  if not exists (
    select 1 from pg_proc
    where proname = 'import_category_counts'
      and 'plan_cache_mode=force_custom_plan' = any (proconfig)
  ) then
    raise exception 'import_category_counts must be planned for the import asked for (plan_cache_mode=force_custom_plan)';
  end if;
end $$;
