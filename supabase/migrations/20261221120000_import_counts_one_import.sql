-- The import's count check (spec 8.0 rule 5) reads only its own import's
-- rows (Issue #117). As a plain SQL function it was planned for "any
-- import", so with another big import in the table it read every row of
-- import_items: about 1.2 s on staging with one 8,650-row import there,
-- sometimes past the 8-second limit, which showed "0 now" for every
-- category. Planned for the import asked for, it takes a few milliseconds.
-- Same answer as before; a new file, because the old one has run on live.

create or replace function public.import_category_counts(target_import uuid)
returns table (path text, bookmarks integer)
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
begin
  return query
  with recursive paths as (
    select c.id, c.name::text as path
    from public.categories c
    where c.parent_id is null and c.deleted_at is null
    union all
    select c.id, p.path || ' / ' || c.name
    from public.categories c join paths p on c.parent_id = p.id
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
end;
$$;
