-- Re-creates the two category functions (Issue #9). They were added to the
-- categories migration after staging had already run it, so staging never got
-- them (live ran the whole file and has them). `create or replace` makes this
-- safe to run on both: on live it changes nothing.
-- A category's bookmarks include those in its subcategories (spec 4.1: opening
-- Food shows Food › Recipes too), newest first. Runs as the caller.
create or replace function public.bookmarks_in_category(category uuid, max_results integer default 200)
returns setof public.bookmarks
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive tree as (
    select id from public.categories where id = category and deleted_at is null
    union all
    select c.id from public.categories c join tree t on c.parent_id = t.id
    where c.deleted_at is null
  )
  select b.*
  from public.bookmarks b
  where b.deleted_at is null
    and b.status = 'active'
    and exists (
      select 1 from public.bookmark_categories bc
      where bc.bookmark_id = b.id and bc.deleted_at is null
        and bc.category_id in (select id from tree)
    )
  order by b.saved_at desc
  limit max_results;
$$;

-- How many bookmarks each live category holds, its subcategories included
-- (each bookmark counted once), for the sidebar. Runs as the caller.
create or replace function public.category_counts()
returns table (category_id uuid, bookmarks integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive tree as (
    select id as root, id from public.categories where deleted_at is null
    union all
    select t.root, c.id from public.categories c join tree t on c.parent_id = t.id
    where c.deleted_at is null
  )
  select t.root, count(distinct bc.bookmark_id)::integer
  from tree t
  join public.bookmark_categories bc on bc.category_id = t.id and bc.deleted_at is null
  join public.bookmarks b on b.id = bc.bookmark_id and b.deleted_at is null and b.status = 'active'
  group by t.root;
$$;
