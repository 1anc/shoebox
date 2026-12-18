-- Filters and sort (Issue #13, spec 5.2 and 5.3).
--
-- Two functions do all the work, both running as the caller, so Row Level
-- Security keeps every person to their own bookmarks:
--   filter_bookmarks: the list for a place (Library, Inbox, a category), with
--     the search words, the filters and the sort.
--   filter_counts: how many bookmarks each filter option would show (FILT-2).
-- Plus the sort each category remembers (categories.sort_order).
--
-- The filters arrive as one JSON object, made by packages/core/src/search/filters.ts:
--   place       'library', 'inbox' or a category id
--   categories  category ids; a bookmark in any of them (or their subcategories) passes
--   types       bookmark types, such as 'video'
--   sites       site names and subreddits ('r/homelab'), ignoring capitals
--   date        'today', 'week', 'month', 'year', a year ('2021') or a range
--               ('2024-01-01..2024-03-31', both days included)
--   tz          the time zone the dates are counted in, such as 'Europe/Paris'
--   notes       true: only bookmarks with a note
--   needs       true: only bookmarks that need details
--   archived    true: only archived bookmarks (otherwise archived ones are hidden)

-- Each category remembers its own sort (spec 5.3). Empty: newest first.
alter table public.categories
  add column sort_order text not null default ''
  check (sort_order in ('', 'newest', 'oldest', 'title', 'random'));

-- The site a bookmark is from, as the Sites filter shows it: the subreddit
-- for Reddit posts ('r/homelab'), otherwise the site's name.
create function public.bookmark_site(url text, site_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    'r/' || substring(url from '^https?://(?:[a-z0-9-]+\.)?reddit\.com/r/([A-Za-z0-9_]+)'),
    nullif(btrim(site_name), ''),
    substring(url from '^https?://(?:www\.)?([^/:?#]+)'),
    ''
  );
$$;

-- The category ids inside the given ones, themselves included, live only.
create function public.category_subtree(roots uuid[])
returns uuid[]
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive tree as (
    select id from public.categories where id = any(roots) and deleted_at is null
    union
    select c.id from public.categories c join tree t on c.parent_id = t.id
    where c.deleted_at is null
  )
  select coalesce(array_agg(id), '{}') from tree;
$$;

-- The time span a date filter means, as [from, to); null for no limit.
create function public.date_span(date_filter text, tz text, out from_at timestamptz, out to_at timestamptz)
language plpgsql
stable
set search_path = ''
as $$
begin
  if date_filter in ('today', 'week', 'month', 'year') then
    from_at := date_trunc(case date_filter when 'today' then 'day' else date_filter end,
      now() at time zone tz) at time zone tz;
  elsif date_filter ~ '^\d{4}$' then
    from_at := make_date(date_filter::integer, 1, 1)::timestamp at time zone tz;
    to_at := make_date(date_filter::integer + 1, 1, 1)::timestamp at time zone tz;
  elsif date_filter ~ '^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$' then
    from_at := split_part(date_filter, '..', 1)::date::timestamp at time zone tz;
    to_at := (split_part(date_filter, '..', 2)::date + 1)::timestamp at time zone tz;
  end if;
end;
$$;

-- The bookmarks of a place that match the search words, with what the
-- filters look at and whether each filter lets them through. Shared by
-- filter_bookmarks and filter_counts, so the list and the counts agree.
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
  cats uuid[],
  ok_archived boolean,
  ok_categories boolean,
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
  chosen uuid[] := array(select jsonb_array_elements_text(coalesce(filters->'categories', '[]'))::uuid);
  inside uuid[];
  types text[] := array(select jsonb_array_elements_text(coalesce(filters->'types', '[]')));
  sites text[] := array(select lower(s) from jsonb_array_elements_text(coalesce(filters->'sites', '[]')) s);
  span record;
  notes boolean := coalesce((filters->>'notes')::boolean, false);
  need boolean := coalesce((filters->>'needs')::boolean, false);
begin
  if place not in ('library', 'inbox') then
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
    rows as (
      select b.id, f.rank, b.type, public.bookmark_site(b.url, b.site_name) as site, b.saved_at,
        btrim(b.note) <> '' as has_note, b.processing_state = 'needs_details' as needs,
        b.status = 'archived' as archived, coalesce(l.cats, '{}') as cats
      from public.bookmarks b
      left join found f on f.id = b.id
      left join links l on l.bookmark_id = b.id
      where b.deleted_at is null
        and (not searching or f.id is not null)
        and case place
          when 'library' then true
          when 'inbox' then l.cats is null
          else l.cats && place_inside
        end
    )
    select r.*,
      r.archived = want_archived,
      cardinality(chosen) = 0 or r.cats && inside,
      cardinality(types) = 0 or r.type::text = any(types),
      cardinality(sites) = 0 or lower(r.site) = any(sites),
      (span.from_at is null or r.saved_at >= span.from_at) and (span.to_at is null or r.saved_at < span.to_at),
      not notes or r.has_note,
      not need or r.needs
    from rows r;
end;
$$;

-- The list (spec 5.2, 5.3): the place's bookmarks that match the search words
-- and every filter. While searching, best match first; otherwise in the
-- chosen order. `seed` keeps a random order steady until it is shuffled again.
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
  where x.ok_archived and x.ok_categories and x.ok_types and x.ok_sites
    and x.ok_date and x.ok_notes and x.ok_needs
  order by
    x.rank,
    case when sort = 'oldest' then b.saved_at end asc,
    case when sort = 'title' then lower(coalesce(nullif(b.title, ''), b.url)) end asc,
    case when sort = 'random' then md5(b.id::text || seed) end,
    b.saved_at desc
  limit max_results;
$$;

-- How many bookmarks each filter option would show (FILT-2): for each
-- option, every other filter that is on still applies. `facet` is 'total',
-- 'types', 'sites', 'categories', 'date', 'notes', 'needs' or 'archived'.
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
      r.ok_categories and r.ok_types and r.ok_sites and r.ok_date and r.ok_notes and r.ok_needs as rest
    from public.filter_rows(filters, query) r
  ),
  -- "All filters but one" for each filter.
  s as materialized (
    select x.*,
      x.ok_archived and x.rest as all_on,
      x.ok_archived and x.ok_categories and x.ok_sites and x.ok_date and x.ok_notes and x.ok_needs as but_types,
      x.ok_archived and x.ok_categories and x.ok_types and x.ok_date and x.ok_notes and x.ok_needs as but_sites,
      x.ok_archived and x.ok_types and x.ok_sites and x.ok_date and x.ok_notes and x.ok_needs as but_categories,
      x.ok_archived and x.ok_categories and x.ok_types and x.ok_sites and x.ok_notes and x.ok_needs as but_date,
      x.ok_archived and x.ok_categories and x.ok_types and x.ok_sites and x.ok_date and x.ok_needs as but_notes,
      x.ok_archived and x.ok_categories and x.ok_types and x.ok_sites and x.ok_date and x.ok_notes as but_needs,
      x.rest as but_archived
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
  select 'date', p.preset, (select count(*)::integer from s where but_date and s.saved_at >= p.from_at)
  from presets p
  union all
  select 'notes', 'true', count(*)::integer from s where but_notes and has_note
  union all
  select 'needs', 'true', count(*)::integer from s where but_needs and needs
  union all
  select 'archived', 'true', count(*)::integer from s where but_archived and archived;
$$;
