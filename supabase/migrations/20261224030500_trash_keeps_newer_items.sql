-- Empty Trash and Delete forever remove only what the owner saw in Trash when
-- they confirmed (Issue #175, spec 4.5, CLAUDE.md product rule 3). Both wait
-- for their Undo notice, so something can reach Trash in between, from the
-- same screen or another device. The screen sends the time its items went to
-- Trash, exactly as the database gave it, so no device's clock matters.
-- Bookmarks now get that time from the database too (categories always did).
--
-- The old forms go in the same step: a page from before this change gets an
-- error and deletes nothing, instead of deleting too much. No data changes.

-- The app used to send the time from its web server. With several servers, or a
-- request that arrives late, a newer item could carry an older time than one
-- already on the screen. The database now writes the moment it really happens.
create function public.stamp_bookmark_trashed() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.deleted_at := clock_timestamp();
  return new;
end;
$$;

create trigger bookmarks_trashed_at before update of deleted_at on public.bookmarks
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.stamp_bookmark_trashed();

drop function public.empty_trash();
drop function public.delete_category_forever(uuid);

-- Removes the caller's bookmarks and categories that went to Trash at or
-- before `up_to` (the newest item on the screen). Without a time, nothing
-- goes. Returns how many of each went.
create function public.empty_trash(up_to timestamptz)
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
  delete from public.bookmarks
  where deleted_at <= up_to and owner_id = (select auth.uid());
  get diagnostics b = row_count;
  -- Leaves first: each round removes trashed categories nothing points at.
  for i in 1..3 loop
    delete from public.categories p
    where p.deleted_at <= up_to and p.owner_id = (select auth.uid())
      and not exists (select 1 from public.categories ch where ch.parent_id = p.id);
    get diagnostics n = row_count;
    c := c + n;
  end loop;
  return query select b, c;
end;
$$;

-- Removes a trashed category for good, with the subcategories that went to
-- Trash with it (same time), deepest first. `trashed` is the time on its row:
-- a category restored and trashed again since then has another time and stays.
-- A subcategory trashed on its own has its own row in Trash, so it stays too,
-- at the top level, where restoring it would have put it anyway.
create function public.delete_category_forever(category uuid, trashed timestamptz)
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
  with recursive tree as (
    select id, 1 as depth from public.categories where id = category and deleted_at = trashed
    union all
    select c.id, t.depth + 1 from public.categories c join tree t on c.parent_id = t.id
    where c.deleted_at = trashed
  )
  select array_agg(id), array_agg(depth) into ids, depths from tree;
  if ids is null then
    return 0;
  end if;
  update public.categories set parent_id = null
  where parent_id = any(ids) and deleted_at <> trashed;
  for d in reverse 3..1 loop
    delete from public.categories
    where id in (select ids[k] from generate_subscripts(ids, 1) k where depths[k] = d)
      and deleted_at = trashed;
    get diagnostics n = row_count;
    removed := removed + n;
  end loop;
  return removed;
end;
$$;

revoke execute on function public.empty_trash(timestamptz) from public, anon;
revoke execute on function public.delete_category_forever(uuid, timestamptz) from public, anon;
grant execute on function public.empty_trash(timestamptz) to authenticated;
grant execute on function public.delete_category_forever(uuid, timestamptz) to authenticated;
