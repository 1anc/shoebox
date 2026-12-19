-- The Trash screen (Issue #11, spec 4.5): Delete forever and Empty Trash.
-- Only what is already in Trash can be removed for good, and only by its
-- owner (CLAUDE.md product rule 3). Nothing is ever removed automatically.

create policy "Owners remove trashed bookmarks for good" on public.bookmarks
  for delete to authenticated
  using (owner_id = (select auth.uid()) and deleted_at is not null);

create policy "Owners remove trashed categories for good" on public.categories
  for delete to authenticated
  using (owner_id = (select auth.uid()) and deleted_at is not null);

-- Removes a trashed category for good, with everything inside it (all of it
-- is in Trash too: trashing takes subcategories along, and a restored
-- subcategory leaves its trashed parent). Deepest first, because a category
-- can't go while something still points at it as its parent. Links to
-- bookmarks go with it; a bookmark with no category left is in the Inbox.
-- Runs as the caller, so the policies above apply.
create function public.delete_category_forever(category uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ids uuid[];
  depths integer[];
  removed integer := 0;
  n integer;
begin
  if not exists (select 1 from public.categories where id = category and deleted_at is not null) then
    return 0;
  end if;
  with recursive tree as (
    select id, 1 as depth from public.categories where id = category
    union all
    select c.id, t.depth + 1 from public.categories c join tree t on c.parent_id = t.id
  )
  select array_agg(id), array_agg(depth) into ids, depths from tree;
  for d in reverse 3..1 loop
    delete from public.categories
    where id in (select ids[k] from generate_subscripts(ids, 1) k where depths[k] = d)
      and deleted_at is not null;
    get diagnostics n = row_count;
    removed := removed + n;
  end loop;
  return removed;
end;
$$;

-- Empty Trash: removes every trashed bookmark and category of the caller for
-- good. Returns how many of each went.
create function public.empty_trash()
returns table (bookmarks integer, categories integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  b integer;
  c integer := 0;
  n integer;
begin
  delete from public.bookmarks where deleted_at is not null and owner_id = (select auth.uid());
  get diagnostics b = row_count;
  -- Leaves first: each round removes trashed categories nothing points at.
  for i in 1..3 loop
    delete from public.categories p
    where p.deleted_at is not null and p.owner_id = (select auth.uid())
      and not exists (select 1 from public.categories ch where ch.parent_id = p.id);
    get diagnostics n = row_count;
    c := c + n;
  end loop;
  return query select b, c;
end;
$$;
