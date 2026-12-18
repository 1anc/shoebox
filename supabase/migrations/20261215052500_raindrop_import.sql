-- Raindrop import (Issue #23, spec 8.0 and 8.1). An import is uploaded as
-- one row per bookmark in the file (import_items), each keeping its original
-- row. The job worker then turns them into bookmarks in batches, and every
-- row ends as exactly one of imported, merged or skipped (spec 8.0 rule 4).
-- Everything an import adds carries its import_id, so it can be undone.

create type public.import_source as enum ('raindrop_csv', 'raindrop_html');
-- uploading: rows still arriving. queued/running: the worker's turn.
-- done: every row has an outcome. undone: "Undo this import" was used.
create type public.import_status as enum ('uploading', 'queued', 'running', 'done', 'undone');
create type public.import_outcome as enum ('imported', 'merged', 'skipped');

alter type public.job_type add value 'import_batch';

-- Imports ----------------------------------------------------------------------

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source public.import_source not null,
  file_name text not null default '',
  -- How many rows the file has; the import isn't done until each has an outcome.
  row_count integer not null check (row_count >= 0),
  status public.import_status not null default 'uploading',
  -- The dry run's counts and the final ones, for the results screen.
  plan jsonb not null default '{}',
  result jsonb not null default '{}',
  started_at timestamptz,
  finished_at timestamptz,
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index imports_owner on public.imports (owner_id, created_at desc);

create trigger imports_updated_at before update on public.imports
  for each row execute function public.set_updated_at();

alter table public.imports enable row level security;

create policy "Owners see their imports" on public.imports
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners start their imports" on public.imports
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owners change their imports" on public.imports
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create table public.import_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  import_id uuid not null references public.imports (id) on delete cascade,
  row_number integer not null check (row_number > 0),
  -- The row exactly as read from the file (spec 8.0 rule 7).
  raw_row jsonb not null,
  -- What Shoebox's rules made of it (packages/core/src/import/raindrop.ts).
  planned jsonb not null,
  outcome public.import_outcome,
  reason text,
  bookmark_id uuid references public.bookmarks (id) on delete set null,
  -- For a merge: the bookmark's fields before, so Undo can put them back.
  merged_before jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (import_id, row_number)
);

create index import_items_todo on public.import_items (import_id, row_number) where outcome is null;
create index import_items_bookmark on public.import_items (bookmark_id);

create trigger import_items_updated_at before update on public.import_items
  for each row execute function public.set_updated_at();

alter table public.import_items enable row level security;

create policy "Owners see their import rows" on public.import_items
  for select to authenticated using (owner_id = (select auth.uid()));
-- Rows can only be added to one's own import while it is still uploading.
create policy "Owners upload their import rows" on public.import_items
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and outcome is null
    and exists (
      select 1 from public.imports i
      where i.id = import_id and i.owner_id = (select auth.uid()) and i.status = 'uploading'
    )
  );

-- What an import added -------------------------------------------------------

alter table public.bookmarks
  add column raindrop_id text,
  add column import_id uuid references public.imports (id) on delete set null;
create index bookmarks_raindrop_id on public.bookmarks (owner_id, raindrop_id)
  where raindrop_id is not null and deleted_at is null;
create index bookmarks_import on public.bookmarks (import_id) where import_id is not null;

alter table public.categories
  add column import_id uuid references public.imports (id) on delete set null;
alter table public.bookmark_categories
  add column import_id uuid references public.imports (id) on delete set null;
create index bookmark_categories_import on public.bookmark_categories (import_id)
  where import_id is not null;

-- The import itself ------------------------------------------------------------

-- The category at this path ("Travel", "Trips", "Norway"), made if missing.
-- Names match live categories ignoring capitals and spaces, like the unique rule.
create function public.import_category_path(owner uuid, target_import uuid, path text[])
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  parent uuid := null;
  found uuid;
  part text;
begin
  foreach part in array path loop
    select c.id into found from public.categories c
    where c.owner_id = owner and c.deleted_at is null
      and c.parent_id is not distinct from parent
      and lower(btrim(c.name)) = lower(btrim(part));
    if found is null then
      insert into public.categories (owner_id, name, parent_id, origin, import_id)
      values (owner, btrim(part), parent, 'import', target_import)
      returning id into found;
    end if;
    parent := found;
  end loop;
  return parent;
end;
$$;

-- Turns up to max_rows waiting rows of one import into bookmarks, and returns
-- how many rows are still waiting. Called by the job worker for the import's
-- owner; it refuses any other owner (architecture pattern 10).
--   - A skip stays a skip, with its reason.
--   - A row matching a live bookmark (by Raindrop id, then by link) is merged
--     into it: its categories are added, never removed (CAT-1); a new note is
--     added below the old one; the earliest saved date is kept.
--   - Anything else becomes a new bookmark, saved_via 'import'.
create function public.import_raindrop_batch(owner uuid, target_import uuid, max_rows integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  imp public.imports;
  item public.import_items;
  p jsonb;
  existing public.bookmarks;
  bookmark uuid;
  category uuid;
  saved timestamptz;
  result_outcome public.import_outcome;
  waiting integer;
begin
  select * into imp from public.imports where id = target_import and owner_id = owner for update;
  if imp.id is null then
    raise exception 'No such import for this owner' using errcode = 'insufficient_privilege';
  end if;
  if imp.status not in ('queued', 'running') then
    return 0;
  end if;
  update public.imports set status = 'running', started_at = coalesce(started_at, now())
  where id = target_import;

  for item in
    select * from public.import_items
    where import_id = target_import and outcome is null
    order by row_number
    limit max_rows
  loop
    p := item.planned;
    if p ->> 'action' = 'skip' then
      update public.import_items set outcome = 'skipped', reason = p ->> 'reason' where id = item.id;
      continue;
    end if;

    saved := coalesce((p ->> 'saved_at')::timestamptz, now());
    existing := null;
    if p ->> 'raindrop_id' is not null then
      select * into existing from public.bookmarks b
      where b.owner_id = owner and b.deleted_at is null and b.raindrop_id = p ->> 'raindrop_id'
      limit 1;
    end if;
    if existing.id is null then
      select * into existing from public.bookmarks b
      -- "<> ''" lets this use the one-bookmark-per-link index.
      where b.owner_id = owner and b.deleted_at is null and b.normalized_url <> ''
        and b.normalized_url = p ->> 'normalized_url'
      limit 1;
    end if;

    if existing.id is not null then
      result_outcome := 'merged';
      bookmark := existing.id;
      update public.import_items set merged_before = jsonb_build_object(
        'title', existing.title, 'description', existing.description, 'note', existing.note,
        'saved_at', existing.saved_at, 'raindrop_id', existing.raindrop_id
      ) where id = item.id;
      update public.bookmarks b set
        title = case when b.title = '' then p ->> 'title' else b.title end,
        description = case when b.description = '' then p ->> 'description' else b.description end,
        note = case
          when p ->> 'note' = '' or position(p ->> 'note' in b.note) > 0 then b.note
          when b.note = '' then p ->> 'note'
          else b.note || e'\n\n' || (p ->> 'note')
        end,
        saved_at = least(b.saved_at, saved),
        raindrop_id = coalesce(b.raindrop_id, p ->> 'raindrop_id')
      where b.id = bookmark;
    else
      result_outcome := 'imported';
      insert into public.bookmarks (
        owner_id, url, original_url, normalized_url, title, description, note, type,
        site_name, status, saved_via, saved_at, processing_state, raindrop_id, import_id
      ) values (
        owner, p ->> 'url', p ->> 'original_url', p ->> 'normalized_url', p ->> 'title',
        p ->> 'description', p ->> 'note', (p ->> 'type')::public.bookmark_type,
        p ->> 'site_name', 'active', 'import', saved, 'done', p ->> 'raindrop_id', target_import
      )
      returning id into bookmark;
    end if;

    if jsonb_array_length(p -> 'category') > 0 then
      category := public.import_category_path(
        owner, target_import, array(select jsonb_array_elements_text(p -> 'category'))
      );
      insert into public.bookmark_categories (owner_id, bookmark_id, category_id, added_by, import_id)
      values (owner, bookmark, category, 'import', target_import)
      on conflict (bookmark_id, category_id) do nothing;
    end if;

    update public.import_items set outcome = result_outcome, bookmark_id = bookmark
    where id = item.id;
  end loop;

  select count(*) into waiting from public.import_items where import_id = target_import and outcome is null;
  if waiting = 0 then
    update public.imports set
      status = 'done',
      finished_at = now(),
      result = (
        select jsonb_build_object(
          'imported', count(*) filter (where outcome = 'imported'),
          'merged', count(*) filter (where outcome = 'merged'),
          'skipped', count(*) filter (where outcome = 'skipped'),
          'rows', count(*)
        )
        from public.import_items where import_id = target_import
      )
    where id = target_import;
  end if;
  return waiting;
end;
$$;

revoke execute on function public.import_category_path(uuid, uuid, text[]) from public, anon, authenticated;
revoke execute on function public.import_raindrop_batch(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.import_raindrop_batch(uuid, uuid, integer) to service_role;

-- Bookmarks per category path ("Travel / Trips") that this import put there,
-- for the count check (spec 8.0 rule 5). Runs as the caller.
create function public.import_category_counts(target_import uuid)
returns table (path text, bookmarks integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive paths as (
    select id, name::text as path from public.categories where parent_id is null and deleted_at is null
    union all
    select c.id, p.path || ' / ' || c.name from public.categories c join paths p on c.parent_id = p.id
    where c.deleted_at is null
  )
  select p.path, count(distinct ii.bookmark_id)::integer
  from public.import_items ii
  join public.bookmark_categories bc
    on bc.bookmark_id = ii.bookmark_id and bc.deleted_at is null
  join paths p on p.id = bc.category_id
  where ii.import_id = target_import
    and ii.outcome in ('imported', 'merged')
    and jsonb_array_length(ii.planned -> 'category') > 0
    and lower(p.path) = lower((
      select string_agg(btrim(x), ' / ') from jsonb_array_elements_text(ii.planned -> 'category') x
    ))
  group by p.path;
$$;

-- "Undo this import" (spec 8.0 rule 8, IMP-6): removes the bookmarks, category
-- links and categories this import added, and puts merged bookmarks back as
-- they were. The owner's own changes since stay: a category that now holds other
-- bookmarks is kept. Runs as the caller, for their own import only.
create function public.undo_import(target_import uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
begin
  if owner is null or not exists (
    select 1 from public.imports where id = target_import and owner_id = owner and status = 'done'
  ) then
    raise exception 'Only a finished import of your own can be undone' using errcode = 'insufficient_privilege';
  end if;
  -- A later import may have merged into what this one added, so the newest
  -- goes first; that keeps "exactly as before" true.
  if exists (
    select 1 from public.imports later, public.imports this
    where this.id = target_import and later.owner_id = owner and later.id <> this.id
      and later.status in ('queued', 'running', 'done') and later.created_at > this.created_at
  ) then
    raise exception 'Undo the newer import first' using errcode = 'object_not_in_prerequisite_state';
  end if;

  delete from public.bookmark_categories where import_id = target_import and owner_id = owner;
  update public.bookmarks b set
    title = ii.merged_before ->> 'title',
    description = ii.merged_before ->> 'description',
    note = ii.merged_before ->> 'note',
    saved_at = (ii.merged_before ->> 'saved_at')::timestamptz,
    raindrop_id = ii.merged_before ->> 'raindrop_id'
  from (
    -- A bookmark merged twice goes back to how it was before the first merge.
    select distinct on (bookmark_id) bookmark_id, merged_before
    from public.import_items
    where import_id = target_import and outcome = 'merged'
    order by bookmark_id, row_number
  ) ii
  where ii.bookmark_id = b.id and b.owner_id = owner;
  -- Undo is the owner's own action, so the bookmarks this import made go for good
  -- (CLAUDE.md product rule 3).
  delete from public.bookmarks where import_id = target_import and owner_id = owner;
  -- Deepest first, and only categories nothing else uses now.
  for i in 1..3 loop
    delete from public.categories c
    where c.import_id = target_import and c.owner_id = owner
      and not exists (select 1 from public.categories k where k.parent_id = c.id)
      and not exists (select 1 from public.bookmark_categories bc where bc.category_id = c.id);
  end loop;
  update public.imports set status = 'undone', undone_at = now() where id = target_import;
end;
$$;

revoke execute on function public.undo_import(uuid) from public, anon;
grant execute on function public.undo_import(uuid) to authenticated;

-- For the dry run: which of these links and Raindrop ids are already live
-- bookmarks, so the owner sees "already saved" before anything is written.
-- Runs as the caller, so it only looks at their own bookmarks.
create function public.import_already_saved(links text[], raindrop_ids text[])
returns table (normalized_url text, raindrop_id text)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.normalized_url, b.raindrop_id
  from public.bookmarks b
  where b.deleted_at is null
    and ((b.normalized_url <> '' and b.normalized_url = any (links))
      or (b.raindrop_id is not null and b.raindrop_id = any (raindrop_ids)));
$$;
