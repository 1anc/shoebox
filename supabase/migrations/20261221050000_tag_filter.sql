-- A tag filter (spec 4.3, 5.2): tapping a tag shows the library filtered by
-- that tag, and the Filters panel gets a searchable tag list. The filters JSON
-- gains `tags` (tag ids: a bookmark with any of them passes), and
-- filter_counts gains a count per tag. filter_rows returns two more columns,
-- which `create or replace` can't do, so the three functions are dropped and
-- made again, as in 20261218050000. They hold no data.

drop function public.filter_counts(jsonb, text);
drop function public.filter_bookmarks(jsonb, text, text, text, integer);
drop function public.filter_rows(jsonb, text);

create function public.filter_rows(filters jsonb, query text)
returns table (
  id uuid,
  rank bigint,
  type public.bookmark_type,
  site text,
  saved_at timestamptz,
  has_note boolean,
  needs boolean,
  archived boolean,
  favorite boolean,
  cats uuid[],
  tags uuid[],
  ok_archived boolean,
  ok_favorite boolean,
  ok_categories boolean,
  ok_tags boolean,
  ok_types boolean,
  ok_sites boolean,
  ok_date boolean,
  ok_notes boolean,
  ok_needs boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  place text := coalesce(filters->>'place', 'library');
  place_inside uuid[];
  searching boolean := btrim(coalesce(query, '')) <> '';
  want_archived boolean := coalesce((filters->>'archived')::boolean, false);
  want_favorite boolean := coalesce((filters->>'favorite')::boolean, false);
  chosen uuid[] := array(select jsonb_array_elements_text(coalesce(filters->'categories', '[]'))::uuid);
  inside uuid[];
  chosen_tags uuid[] := array(select jsonb_array_elements_text(coalesce(filters->'tags', '[]'))::uuid);
  types text[] := array(select jsonb_array_elements_text(coalesce(filters->'types', '[]')));
  sites text[] := array(select lower(s) from jsonb_array_elements_text(coalesce(filters->'sites', '[]')) s);
  span record;
  notes boolean := coalesce((filters->>'notes')::boolean, false);
  need boolean := coalesce((filters->>'needs')::boolean, false);
begin
  if place = 'archive' then
    want_archived := true;
  elsif place not in ('library', 'inbox', 'favorites') then
    place_inside := public.category_subtree(array[place::uuid]);
  end if;
  inside := public.category_subtree(chosen);
  span := public.date_span(filters->>'date', coalesce(filters->>'tz', 'UTC'));
  return query
    with found as (
      -- With search words: search's own matches, in its order (best first).
      select s.id, s.ordinality as rank
      from public.search_bookmarks(query, 100000) with ordinality as s
      where searching
    ),
    links as (
      select bc.bookmark_id, array_agg(bc.category_id) as cats
      from public.bookmark_categories bc
      join public.categories c on c.id = bc.category_id and c.deleted_at is null
      where bc.deleted_at is null
      group by bc.bookmark_id
    ),
    tag_links as (
      select bt.bookmark_id, array_agg(bt.tag_id) as tags
      from public.bookmark_tags bt
      join public.tags t on t.id = bt.tag_id and t.deleted_at is null and t.merged_into is null
      where bt.removed_at is null
      group by bt.bookmark_id
    ),
    rows as (
      select b.id, f.rank, b.type, public.bookmark_site(b.url, b.site_name) as site, b.saved_at,
        btrim(b.note) <> '' as has_note, b.processing_state = 'needs_details' as needs,
        b.status = 'archived' as archived, b.is_favorite as favorite,
        coalesce(l.cats, '{}') as cats, coalesce(tl.tags, '{}') as tags
      from public.bookmarks b
      left join found f on f.id = b.id
      left join links l on l.bookmark_id = b.id
      left join tag_links tl on tl.bookmark_id = b.id
      where b.deleted_at is null
        and (not searching or f.id is not null)
        and case place
          when 'library' then true
          when 'inbox' then l.cats is null
          when 'favorites' then b.is_favorite
          when 'archive' then true
          else l.cats && place_inside
        end
    )
    select r.*,
      r.archived = want_archived,
      not want_favorite or r.favorite,
      cardinality(chosen) = 0 or r.cats && inside,
      cardinality(chosen_tags) = 0 or r.tags && chosen_tags,
      cardinality(types) = 0 or r.type::text = any(types),
      cardinality(sites) = 0 or lower(r.site) = any(sites),
      (span.from_at is null or r.saved_at >= span.from_at) and (span.to_at is null or r.saved_at < span.to_at),
      not notes or r.has_note,
      not need or r.needs
    from rows r;
end;
$$;

-- The list (spec 5.2, 5.3): the place's bookmarks that match the search words
-- and every filter. 'best' keeps the search's own order; `seed` keeps a
-- random order steady until it is shuffled again.
create function public.filter_bookmarks(
  filters jsonb,
  query text default '',
  sort text default 'newest',
  seed text default '',
  max_results integer default 200
)
returns setof public.bookmarks
language sql
stable
security invoker
set search_path = ''
as $$
  select b.*
  from public.filter_rows(filters, query) x
  join public.bookmarks b on b.id = x.id
  where x.ok_archived and x.ok_favorite and x.ok_categories and x.ok_tags and x.ok_types
    and x.ok_sites and x.ok_date and x.ok_notes and x.ok_needs
  order by
    case when sort = 'best' then x.rank end,
    case when sort = 'oldest' then b.saved_at end asc,
    case when sort = 'opened' then b.last_opened_at end desc nulls last,
    case when sort = 'title' then lower(coalesce(nullif(b.title, ''), b.url)) end asc,
    case when sort = 'random' then md5(b.id::text || seed) end,
    b.saved_at desc
  limit max_results;
$$;

-- How many bookmarks each filter option would show (FILT-2): for each
-- option, every other filter that is on still applies. `facet` is 'total',
-- 'types', 'sites', 'categories', 'tags', 'date', 'notes', 'needs', 'archived' or 'favorites'.
-- Sites: the 100 biggest, plus any that are chosen.
create function public.filter_counts(filters jsonb, query text default '')
returns table (facet text, value text, bookmarks integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with x as materialized (
    select r.*,
      r.ok_categories and r.ok_tags and r.ok_types and r.ok_sites and r.ok_date and r.ok_notes and r.ok_needs as rest
    from public.filter_rows(filters, query) r
  ),
  -- "All filters but one" for each filter.
  s as materialized (
    select x.*,
      x.ok_archived and x.ok_favorite and x.rest as all_on,
      x.ok_archived and x.ok_favorite and x.ok_categories and x.ok_tags and x.ok_sites and x.ok_date and x.ok_notes and x.ok_needs as but_types,
      x.ok_archived and x.ok_favorite and x.ok_categories and x.ok_tags and x.ok_types and x.ok_date and x.ok_notes and x.ok_needs as but_sites,
      x.ok_archived and x.ok_favorite and x.ok_tags and x.ok_types and x.ok_sites and x.ok_date and x.ok_notes and x.ok_needs as but_categories,
      x.ok_archived and x.ok_favorite and x.ok_categories and x.ok_tags and x.ok_types and x.ok_sites and x.ok_notes and x.ok_needs as but_date,
      x.ok_archived and x.ok_favorite and x.ok_categories and x.ok_tags and x.ok_types and x.ok_sites and x.ok_date and x.ok_needs as but_notes,
      x.ok_archived and x.ok_favorite and x.ok_categories and x.ok_tags and x.ok_types and x.ok_sites and x.ok_date and x.ok_notes as but_needs,
      x.ok_archived and x.ok_favorite and x.ok_categories and x.ok_types and x.ok_sites and x.ok_date and x.ok_notes and x.ok_needs as but_tags,
      x.ok_favorite and x.rest as but_archived,
      x.ok_archived and x.rest as but_favorite
    from x
  ),
  tz as (select coalesce(filters->>'tz', 'UTC') as name),
  presets as (
    select p.preset, (public.date_span(p.preset, tz.name)).from_at
    from unnest(array['today', 'week', 'month', 'year']) p(preset), tz
  ),
  chosen_sites as (
    select lower(v) as site from jsonb_array_elements_text(coalesce(filters->'sites', '[]')) v
  ),
  tree as (
    with recursive t as (
      select c.id as root, c.id from public.categories c where c.deleted_at is null
      union all
      select t.root, c.id from public.categories c join t on c.parent_id = t.id
      where c.deleted_at is null
    )
    select * from t
  )
  select 'total', '', count(*)::integer from s where all_on
  union all
  select 'types', s.type::text, count(*)::integer from s where but_types group by s.type
  union all
  (
    select 'sites', min(s.site), count(*)::integer from s
    where but_sites and s.site <> ''
    group by lower(s.site)
    order by lower(s.site) in (select site from chosen_sites) desc, count(*) desc, min(s.site)
    limit greatest(100, (select count(*) from chosen_sites))
  )
  union all
  select 'categories', t.root::text, count(distinct s.id)::integer
  from s cross join unnest(s.cats) u(id) join tree t on t.id = u.id
  where s.but_categories
  group by t.root
  union all
  select 'tags', u.id::text, count(*)::integer
  from s cross join unnest(s.tags) u(id)
  where s.but_tags
  group by u.id
  union all
  select 'date', p.preset, (select count(*)::integer from s where but_date and s.saved_at >= p.from_at)
  from presets p
  union all
  select 'notes', 'true', count(*)::integer from s where but_notes and has_note
  union all
  select 'needs', 'true', count(*)::integer from s where but_needs and needs
  union all
  select 'archived', 'true', count(*)::integer from s where but_archived and archived
  union all
  select 'favorites', 'true', count(*)::integer from s where but_favorite and favorite;
$$;
