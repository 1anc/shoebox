-- "Last opened" sort (spec 5.3): most recently opened first; bookmarks
-- never opened come after, newest saved first. Opens are recorded by the
-- activity migration (bookmarks.last_opened_at, Issue #16).

-- A category can remember it too.
alter table public.categories drop constraint categories_sort_order_check;
alter table public.categories
  add constraint categories_sort_order_check
  check (sort_order in ('', 'newest', 'oldest', 'opened', 'title', 'random'));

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
    x.rank,
    case when sort = 'oldest' then b.saved_at end asc,
    case when sort = 'opened' then b.last_opened_at end desc nulls last,
    case when sort = 'title' then lower(coalesce(nullif(b.title, ''), b.url)) end asc,
    case when sort = 'random' then md5(b.id::text || seed) end,
    b.saved_at desc
  limit max_results;
$$;
