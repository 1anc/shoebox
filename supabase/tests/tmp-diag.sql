-- TEMPORARY, read-only in effect (Issue #60): everything below runs in one
-- transaction that is rolled back. Prints only timings and plans.
\pset pager off
\timing on
begin;
set local statement_timeout = '60s';
create function pg_temp.mk(owner uuid, imp uuid, n int) returns void language plpgsql as $$
begin
  insert into public.imports (id, owner_id, source, row_count, status) values (imp, owner, 'raindrop_csv', n, 'queued');
  insert into public.import_items (owner_id, import_id, row_number, raw_row, planned)
  select owner, imp, i, '{}'::jsonb, jsonb_build_object(
    'row', i, 'raindrop_id', 'diag' || i, 'action', 'import',
    'url', 'https://diag' || i || '.example/', 'original_url', 'https://diag' || i || '.example/',
    'normalized_url', 'diag' || i || '.example/', 'title', 'T ' || i, 'description', '', 'note', '', 'type', 'other',
    'site_name', 'x', 'saved_at', '2023-01-01T10:00:00Z',
    'category', case when i % 3 = 0 then jsonb_build_array('Diag ' || (i % 5), 'Sub ' || i) else jsonb_build_array('Diag ' || (i % 5)) end)
  from generate_series(1, n) i;
  perform public.import_raindrop_batch(owner, imp, n);
end $$;
select pg_temp.mk(id, '00000000-0000-4000-8000-00000000d1a9', 19) from auth.users where email = 'preview-check@shoebox.invalid';
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true)
from auth.users where email = 'preview-check@shoebox.invalid';
set local role authenticated;
explain (analyze, buffers, timing off) select * from public.import_category_counts('00000000-0000-4000-8000-00000000d1a9');
reset role;
create function pg_temp.counts_custom(target_import uuid)
returns table (path text, bookmarks integer)
language plpgsql stable security invoker set search_path = '' set plan_cache_mode = force_custom_plan
as $f$
#variable_conflict use_column
begin
  return query
  with recursive paths as (
    select c.id, c.name::text as path from public.categories c where c.parent_id is null and c.deleted_at is null
    union all
    select c.id, p.path || ' / ' || c.name from public.categories c join paths p on c.parent_id = p.id
    where c.deleted_at is null
  )
  select p.path, count(distinct ii.bookmark_id)::integer
  from public.import_items ii
  join public.bookmark_categories bc
    on bc.bookmark_id = ii.bookmark_id and bc.deleted_at is null
  join paths p on p.id = bc.category_id
  where ii.import_id = target_import
    and ii.outcome in ('imported', 'merged')
    and jsonb_array_length(ii.planned -> 'category') > 0
    and lower(p.path) = lower((
      select string_agg(btrim(x), ' / ') from jsonb_array_elements_text(ii.planned -> 'category') x
    ))
  group by p.path;
end $f$;
grant execute on function pg_temp.counts_custom(uuid) to authenticated;
set local role authenticated;
explain (analyze, buffers, timing off) select * from pg_temp.counts_custom('00000000-0000-4000-8000-00000000d1a9');
select * from pg_temp.counts_custom('00000000-0000-4000-8000-00000000d1a9') order by 1;
select * from public.import_category_counts('00000000-0000-4000-8000-00000000d1a9') order by 1;
reset role;
select relname, seq_scan, idx_scan from pg_stat_xact_user_tables where relname = 'import_items';
rollback;
