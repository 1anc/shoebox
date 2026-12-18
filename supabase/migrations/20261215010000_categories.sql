-- Categories (Issue #9, spec 2.4 and 4.1): nested categories, many per
-- bookmark, and the Inbox (a bookmark with no category).
-- Only the columns this step needs; layout, sort and the Raindrop link arrive
-- with their own features.

-- Who made a category, and who put a bookmark in one (architecture: rules).
create type public.category_origin as enum ('user', 'import', 'ai');
create type public.added_by as enum ('user', 'import', 'ai');

-- Categories -----------------------------------------------------------------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (btrim(name) <> '' and char_length(name) <= 100),
  parent_id uuid references public.categories (id),
  -- A Lucide icon name or an emoji (spec 4.2). Empty: the default folder icon.
  icon text not null default '',
  color text not null default '',
  pinned boolean not null default false,
  position integer not null default 0,
  origin public.category_origin not null default 'user',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);

-- A name is unique among its live siblings, ignoring capitals ("Food" and
-- "food" side by side would be confusing). Top-level categories are siblings too.
create unique index categories_sibling_name on public.categories (
  owner_id,
  coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(btrim(name))
) where deleted_at is null;
create index categories_owner on public.categories (owner_id) where deleted_at is null;
create index categories_parent on public.categories (parent_id);

create trigger categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

-- Checks every change of place: the parent is the owner's own, live, not the
-- category itself or something inside it, and the result is at most 3 levels
-- deep, counting everything inside the category being moved (spec 4.1).
create function public.check_category_place() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent public.categories;
  depth_above integer := 0;
  depth_below integer;
  cursor_id uuid := new.parent_id;
begin
  if new.parent_id is null then
    depth_above := 0;
  else
    select * into parent from public.categories where id = new.parent_id;
    if parent.id is null or parent.owner_id <> new.owner_id then
      raise exception 'That category does not exist' using errcode = 'foreign_key_violation';
    end if;
    if parent.deleted_at is not null and new.deleted_at is null then
      raise exception 'That category is in Trash' using errcode = 'check_violation';
    end if;
    -- Walk up from the new parent: count the levels and refuse loops.
    while cursor_id is not null loop
      if cursor_id = new.id then
        raise exception 'A category cannot go inside itself' using errcode = 'check_violation';
      end if;
      depth_above := depth_above + 1;
      if depth_above > 3 then exit; end if;
      select c.parent_id into cursor_id from public.categories c where c.id = cursor_id;
    end loop;
  end if;

  -- How many levels the category holds, itself included.
  with recursive below as (
    select new.id as id, 1 as depth
    union all
    select c.id, b.depth + 1
    from public.categories c join below b on c.parent_id = b.id
    where c.deleted_at is null and b.depth < 4
  )
  select max(depth) into depth_below from below;

  if depth_above + depth_below > 3 then
    raise exception 'Categories can be at most 3 levels deep' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger categories_place before insert or update of parent_id, deleted_at
  on public.categories
  for each row execute function public.check_category_place();

alter table public.categories enable row level security;

create policy "Owners see their categories" on public.categories
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners add their categories" on public.categories
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owners change their categories" on public.categories
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
-- No delete policy: categories go to Trash (deleted_at), never straight out.

-- Bookmarks in categories ------------------------------------------------------

create table public.bookmark_categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bookmark_id uuid not null references public.bookmarks (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  -- Manual order inside the category.
  position integer not null default 0,
  added_by public.added_by not null default 'user',
  added_at timestamptz not null default now(),
  -- Set when the owner takes the bookmark out of the category. Putting it back
  -- clears it, so there is one row per bookmark and category.
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bookmark_id, category_id)
);

create index bookmark_categories_category on public.bookmark_categories (category_id)
  where deleted_at is null;
create index bookmark_categories_owner on public.bookmark_categories (owner_id)
  where deleted_at is null;

create trigger bookmark_categories_updated_at before update on public.bookmark_categories
  for each row execute function public.set_updated_at();

-- A link joins a bookmark and a category of the same owner. (Row Level
-- Security hides other people's rows, but foreign keys don't, so check here.)
create function public.check_bookmark_category_owner() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.bookmarks where id = new.bookmark_id and owner_id = new.owner_id)
     or not exists (select 1 from public.categories where id = new.category_id and owner_id = new.owner_id)
  then
    raise exception 'That bookmark or category does not exist' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;

create trigger bookmark_categories_owner before insert or update of bookmark_id, category_id, owner_id
  on public.bookmark_categories
  for each row execute function public.check_bookmark_category_owner();

alter table public.bookmark_categories enable row level security;

create policy "Owners see their category links" on public.bookmark_categories
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners add their category links" on public.bookmark_categories
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owners change their category links" on public.bookmark_categories
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Trash ----------------------------------------------------------------------

-- Moves a category and everything inside it to Trash in one step, all with the
-- same time, so restoring brings back exactly that group. Bookmark links are
-- kept: a bookmark whose only categories are in Trash shows in the Inbox, and
-- leaves it again on restore (spec 4.1). Runs as the caller (Row Level Security).
create function public.trash_category(category uuid)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with recursive tree as (
    select id from public.categories where id = category and deleted_at is null
    union all
    select c.id from public.categories c join tree t on c.parent_id = t.id
    where c.deleted_at is null
  ), done as (
    update public.categories set deleted_at = now()
    where id in (select id from tree)
    returning 1
  )
  select count(*)::integer from done;
$$;

-- Brings back a category from Trash with everything that went with it. If its
-- parent is still in Trash, it comes back at the top level.
create function public.restore_category(category uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  trashed_at timestamptz;
  ids uuid[];
  depths integer[];
  restored integer;
begin
  select deleted_at into trashed_at from public.categories where id = category;
  if trashed_at is null then
    return 0;
  end if;

  update public.categories c set parent_id = null
  where c.id = category
    and exists (select 1 from public.categories p where p.id = c.parent_id and p.deleted_at is not null);

  -- Everything that went to Trash with it, by level.
  with recursive tree as (
    select id, 1 as depth from public.categories where id = category
    union all
    select c.id, t.depth + 1 from public.categories c join tree t on c.parent_id = t.id
    where c.deleted_at = trashed_at
  )
  select array_agg(id order by depth), array_agg(depth order by depth)
  into ids, depths from tree;

  -- Parents first, so each one is live again before its children come back.
  for i in 1..3 loop
    update public.categories set deleted_at = null
    where id in (select ids[k] from generate_subscripts(ids, 1) k where depths[k] = i);
  end loop;
  restored := coalesce(array_length(ids, 1), 0);
  return restored;
end;
$$;

-- The Inbox (spec 2.4): live bookmarks with no live link to a live category.
-- A view that runs as the caller, so Row Level Security still applies.
create view public.inbox_bookmarks with (security_invoker = true) as
select b.*
from public.bookmarks b
where b.deleted_at is null
  and b.status = 'active'
  and not exists (
    select 1
    from public.bookmark_categories bc
    join public.categories c on c.id = bc.category_id
    where bc.bookmark_id = b.id and bc.deleted_at is null and c.deleted_at is null
  );

-- A category's bookmarks include those in its subcategories (spec 4.1: opening
-- Food shows Food › Recipes too), newest first. Runs as the caller.
create function public.bookmarks_in_category(category uuid, max_results integer default 200)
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
create function public.category_counts()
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
