-- The import's count check reads only its own import's rows (Issue #117).
-- With another, big import in the table, the count used to plan for "any
-- import" and read the whole import_items table; on the small staging
-- database that took 1-7 s and sometimes hit the 8-second limit, so the
-- check showed "0 now" for every category.

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'speed-big'),
  ('00000000-0000-0000-0000-0000000000c2', 'speed-small');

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

select pg_temp.import_of('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000001c1', 6000);
-- As on staging: the table's statistics know only the big import.
analyze public.import_items;
select pg_temp.import_of('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000001c2', 12);

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2"}', false); end $$;
do $$
declare
  before bigint;
  counted integer;
begin
  select coalesce(seq_scan, 0) into before from pg_stat_xact_user_tables where relname = 'import_items';
  select sum(bookmarks) into counted
  from public.import_category_counts('00000000-0000-0000-0000-0000000001c2');
  if counted <> 12 then
    raise exception 'The count check should count the 12 imported bookmarks, got %', counted;
  end if;
  if (select coalesce(seq_scan, 0) from pg_stat_xact_user_tables where relname = 'import_items') > before then
    raise exception 'The count check read the whole import_items table instead of one import';
  end if;
end $$;
reset role;
