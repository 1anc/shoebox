-- Raindrop import and the Save history (Issue #23 with #16, spec 2.1 and 8.1).
-- When an imported row matches a bookmark that is already saved, the bookmark
-- keeps the earliest save (its saved date and where it was saved), and the
-- other save becomes a 'saved' event in its Save history, as the owner decided for
-- duplicates (Issue #66). Undo removes those events too.
-- A new file, because the import migration has already run on staging.

create or replace function public.import_raindrop_batch(owner uuid, target_import uuid, max_rows integer)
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
        'saved_at', existing.saved_at, 'saved_via', existing.saved_via,
        'raindrop_id', existing.raindrop_id
      ) where id = item.id;
      -- Save history (spec 2.1): the bookmark keeps the earliest save, and the
      -- other one becomes a 'saved' event. Its id names this import and row,
      -- so Undo can find it. A save already known (same time on the bookmark
      -- or in its history, as when the same file is imported again) adds nothing.
      if saved <> existing.saved_at and not exists (
        select 1 from public.activity_events e
        where e.bookmark_id = bookmark and e.event = 'saved'
          and e.at = greatest(saved, existing.saved_at)
      ) then
        insert into public.activity_events (owner_id, bookmark_id, event, device, at, client_save_id)
        values (
          owner, bookmark, 'saved',
          case when saved < existing.saved_at then existing.saved_via else 'import' end,
          greatest(saved, existing.saved_at),
          'import:' || target_import || ':' || item.row_number
        )
        on conflict do nothing;
      end if;
      update public.bookmarks b set
        title = case when b.title = '' then p ->> 'title' else b.title end,
        description = case when b.description = '' then p ->> 'description' else b.description end,
        note = case
          when p ->> 'note' = '' or position(p ->> 'note' in b.note) > 0 then b.note
          when b.note = '' then p ->> 'note'
          else b.note || e'\n\n' || (p ->> 'note')
        end,
        saved_at = least(b.saved_at, saved),
        saved_via = case when saved < b.saved_at then 'import' else b.saved_via end,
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


create or replace function public.undo_import(target_import uuid)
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
    saved_via = coalesce((ii.merged_before ->> 'saved_via')::public.saved_via, b.saved_via),
    raindrop_id = ii.merged_before ->> 'raindrop_id'
  from (
    -- A bookmark merged twice goes back to how it was before the first merge.
    select distinct on (bookmark_id) bookmark_id, merged_before
    from public.import_items
    where import_id = target_import and outcome = 'merged'
    order by bookmark_id, row_number
  ) ii
  where ii.bookmark_id = b.id and b.owner_id = owner;
  delete from public.activity_events
  where owner_id = owner and client_save_id like 'import:' || target_import || ':%';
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

