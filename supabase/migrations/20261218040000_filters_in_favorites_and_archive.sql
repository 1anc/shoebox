-- Filters and sort inside Favorites and Archive (spec 4.5, 5.2, 5.3).
--
-- filter_rows learns two more places besides 'library', 'inbox' and a
-- category id: 'favorites' (starred bookmarks) and 'archive' (archived
-- bookmarks only, whatever the Archived filter says). filter_bookmarks and
-- filter_counts use filter_rows, so both follow. Same columns as before.

create or replace function public.filter_rows(filters jsonb, query text)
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
          when 'favorites' then b.is_favorite
          when 'archive' then true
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
