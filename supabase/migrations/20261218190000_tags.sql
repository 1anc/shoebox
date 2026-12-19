-- Tags (Issue #11, spec 4.3): cross-cutting labels, many per bookmark.
-- The owner can add, rename, merge and remove them. AI tags (Phase 3) use the same
-- tables with added_by = 'ai'. Kind (format, purpose, place...) arrives with AI tags.

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (btrim(name) <> '' and char_length(name) <= 50 and name !~ '^#'),
  -- Other spellings that mean this tag, such as "recipes" for "recipe" after a merge.
  aliases text[] not null default '{}',
  -- Set when this tag was merged into another; its links moved there.
  merged_into uuid references public.tags (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (merged_into is distinct from id)
);

-- One live tag per name per person, ignoring capitals and spaces at the ends.
create unique index tags_name on public.tags (owner_id, lower(btrim(name))) where deleted_at is null;

create trigger tags_updated_at before update on public.tags
  for each row execute function public.set_updated_at();

alter table public.tags enable row level security;

create policy "Owners see their tags" on public.tags
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners add their tags" on public.tags
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owners change their tags" on public.tags
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
-- No delete policy: a removed tag is marked (deleted_at), never removed outright.

create table public.bookmark_tags (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bookmark_id uuid not null references public.bookmarks (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  added_by public.added_by not null default 'user',
  -- How sure the AI was (Phase 3); empty for the owner's own tags.
  confidence real check (confidence between 0 and 1),
  -- Set when the tag is taken off this bookmark. The row stays, so an AI tag
  -- The owner removed is never added again (TAG-1).
  removed_at timestamptz,
  -- Set on links a merge moved here, so Undo can move them back.
  merged_from uuid references public.tags (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bookmark_id, tag_id)
);

create index bookmark_tags_tag on public.bookmark_tags (tag_id) where removed_at is null;
create index bookmark_tags_owner on public.bookmark_tags (owner_id) where removed_at is null;

create trigger bookmark_tags_updated_at before update on public.bookmark_tags
  for each row execute function public.set_updated_at();

-- A link joins a bookmark and a tag of the same owner (Row Level Security
-- hides other people's rows, but foreign keys don't).
create function public.check_bookmark_tag_owner() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.bookmarks where id = new.bookmark_id and owner_id = new.owner_id)
     or not exists (select 1 from public.tags where id = new.tag_id and owner_id = new.owner_id)
  then
    raise exception 'That bookmark or tag does not exist' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;

create trigger bookmark_tags_owner before insert or update of bookmark_id, tag_id, owner_id
  on public.bookmark_tags
  for each row execute function public.check_bookmark_tag_owner();

alter table public.bookmark_tags enable row level security;

create policy "Owners see their tag links" on public.bookmark_tags
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners add their tag links" on public.bookmark_tags
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owners change their tag links" on public.bookmark_tags
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Merges one tag into another (spec 4.3): every bookmark with the source tag
-- gets the target tag, the source's name becomes an alias of the target, and
-- the source is marked merged. A bookmark that already has the target keeps
-- its own link. Removed links move too, so a removed AI tag stays removed.
-- Runs as the caller (Row Level Security). Undo: unmerge_tags.
create function public.merge_tags(source uuid, target uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  src public.tags;
  moved integer;
begin
  select * into src from public.tags where id = source and deleted_at is null;
  if src.id is null or source = target
     or not exists (select 1 from public.tags where id = target and deleted_at is null) then
    raise exception 'Those tags can''t be merged' using errcode = 'check_violation';
  end if;
  update public.bookmark_tags l set tag_id = target, merged_from = source
  where l.tag_id = source
    and not exists (
      select 1 from public.bookmark_tags t where t.bookmark_id = l.bookmark_id and t.tag_id = target
    );
  get diagnostics moved = row_count;
  update public.tags set aliases = array_append(array_remove(aliases, src.name), src.name)
  where id = target;
  update public.tags set deleted_at = now(), merged_into = target where id = source;
  return moved;
end;
$$;

-- Undoes a merge: the source tag comes back with the links that moved.
create function public.unmerge_tags(source uuid, target uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  src public.tags;
  moved integer;
begin
  select * into src from public.tags where id = source and merged_into = target;
  if src.id is null then
    return 0;
  end if;
  update public.tags set deleted_at = null, merged_into = null where id = source;
  update public.bookmark_tags set tag_id = source, merged_from = null
  where tag_id = target and merged_from = source;
  get diagnostics moved = row_count;
  update public.tags set aliases = array_remove(aliases, src.name) where id = target;
  return moved;
end;
$$;

-- How many live bookmarks each live tag is on, for tag lists.
create function public.tag_counts()
returns table (tag_id uuid, bookmarks integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.tag_id, count(*)::integer
  from public.bookmark_tags l
  join public.tags t on t.id = l.tag_id and t.deleted_at is null
  join public.bookmarks b on b.id = l.bookmark_id and b.deleted_at is null
  where l.removed_at is null
  group by l.tag_id;
$$;
