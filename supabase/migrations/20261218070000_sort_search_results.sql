-- Sorting search results (spec 5.3): a search starts on 'best' (Best match,
-- the search's own order), and the owner can pick any other sort for it. Before,
-- search results were always in best-match order, whatever the sort.

create or replace function public.filter_bookmarks(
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
  where x.ok_archived and x.ok_favorite and x.ok_categories and x.ok_types and x.ok_sites
    and x.ok_date and x.ok_notes and x.ok_needs
  order by
    case when sort = 'best' then x.rank end,
    case when sort = 'oldest' then b.saved_at end asc,
    case when sort = 'opened' then b.last_opened_at end desc nulls last,
    case when sort = 'title' then lower(coalesce(nullif(b.title, ''), b.url)) end asc,
    case when sort = 'random' then md5(b.id::text || seed) end,
    b.saved_at desc
  limit max_results;
$$;
