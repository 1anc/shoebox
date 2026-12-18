-- AI category suggestions (Issue #26, spec 4.4) and the AI daily budget
-- (architecture pattern 1). AI only suggests: nothing here changes a
-- bookmark's categories until the owner approves (CLAUDE.md product rule 2).

alter type public.job_type add value if not exists 'suggest_categories';

create type public.ai_suggestion_kind as enum ('category', 'tag', 'icon');
create type public.ai_suggestion_status as enum ('pending', 'approved', 'rejected');

-- Suggestions ----------------------------------------------------------------

create table public.ai_suggestions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind public.ai_suggestion_kind not null,
  -- What the suggestion is about: a bookmark (category, tag) or a category (icon).
  bookmark_id uuid references public.bookmarks (id) on delete cascade,
  category_id uuid references public.categories (id) on delete cascade,
  -- A category suggestion names an existing category, or proposes a new one
  -- ("+ new") by name and parent. Approving a "+ new" fills in target_category_id.
  target_category_id uuid references public.categories (id) on delete cascade,
  proposed_name text check (proposed_name is null or (btrim(proposed_name) <> '' and char_length(proposed_name) <= 100)),
  proposed_parent_id uuid references public.categories (id) on delete cascade,
  -- A tag name or an icon name.
  value text check (value is null or char_length(value) <= 100),
  confidence real not null check (confidence >= 0 and confidence <= 1),
  -- The AI's short reason, shown in small grey text in Review.
  reason text not null default '' check (char_length(reason) <= 300),
  -- Which model made it, such as "gemini-3.5-flash-lite".
  model text not null,
  status public.ai_suggestion_status not null default 'pending',
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    case kind
      when 'category' then bookmark_id is not null and (target_category_id is not null or proposed_name is not null)
      when 'tag' then bookmark_id is not null and value is not null
      when 'icon' then category_id is not null and value is not null
    end
  )
);

-- The same suggestion is never made twice for a bookmark, so a skipped one
-- doesn't come back when the bookmark is processed again.
create unique index ai_suggestions_one_existing on public.ai_suggestions (bookmark_id, target_category_id)
  where kind = 'category' and proposed_name is null;
create unique index ai_suggestions_one_new on public.ai_suggestions (
  bookmark_id,
  coalesce(proposed_parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
  lower(btrim(proposed_name))
) where kind = 'category' and proposed_name is not null;
create index ai_suggestions_pending on public.ai_suggestions (owner_id, created_at desc)
  where status = 'pending';
create index ai_suggestions_bookmark on public.ai_suggestions (bookmark_id);

create trigger ai_suggestions_updated_at before update on public.ai_suggestions
  for each row execute function public.set_updated_at();

-- Everything a suggestion points at belongs to the same owner.
create function public.check_ai_suggestion_owner() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.bookmark_id is not null and not exists (
        select 1 from public.bookmarks where id = new.bookmark_id and owner_id = new.owner_id))
     or exists (
        select 1 from unnest(array[new.category_id, new.target_category_id, new.proposed_parent_id]) as ref(id)
        where ref.id is not null and not exists (
          select 1 from public.categories c where c.id = ref.id and c.owner_id = new.owner_id))
  then
    raise exception 'That bookmark or category does not exist' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;

create trigger ai_suggestions_owner before insert or update on public.ai_suggestions
  for each row execute function public.check_ai_suggestion_owner();

alter table public.ai_suggestions enable row level security;

-- Owners see and decide their suggestions. Only the background worker adds
-- them, through the owner-scoped helper (architecture pattern 10).
create policy "Owners see their suggestions" on public.ai_suggestions
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners decide their suggestions" on public.ai_suggestions
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Approving a category suggestion (CAT-2): creates the category for a
-- "+ new" one (or uses a same-named one that exists by now), then adds the
-- bookmark to it, marked as added by approved AI. Runs as the caller, so Row
-- Level Security limits it to their own rows. Returns the category's id.
create function public.approve_category_suggestion(suggestion uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s public.ai_suggestions;
  category uuid;
begin
  select * into s from public.ai_suggestions
  where id = suggestion and kind = 'category' and status = 'pending';
  if s.id is null then
    raise exception 'That suggestion is no longer waiting' using errcode = 'no_data_found';
  end if;

  category := s.target_category_id;
  if category is not null and not exists (
    select 1 from public.categories where id = category and deleted_at is null
  ) then
    -- A "+ new" category that went to Trash (for example by Undo) is made again.
    if s.proposed_name is null then
      raise exception 'That category is in Trash' using errcode = 'check_violation';
    end if;
    category := null;
  end if;

  if category is null then
    select id into category from public.categories
    where owner_id = s.owner_id and deleted_at is null
      and parent_id is not distinct from s.proposed_parent_id
      and lower(btrim(name)) = lower(btrim(s.proposed_name));
    if category is null then
      insert into public.categories (owner_id, name, parent_id, origin)
      values (s.owner_id, btrim(s.proposed_name), s.proposed_parent_id, 'ai')
      returning id into category;
    end if;
    -- Other waiting suggestions for the same new category now point at it.
    update public.ai_suggestions set target_category_id = category
    where owner_id = s.owner_id and kind = 'category' and status = 'pending'
      and target_category_id is null
      and proposed_parent_id is not distinct from s.proposed_parent_id
      and lower(btrim(proposed_name)) = lower(btrim(s.proposed_name));
  end if;

  insert into public.bookmark_categories (owner_id, bookmark_id, category_id, added_by)
  values (s.owner_id, s.bookmark_id, category, 'ai')
  on conflict (bookmark_id, category_id) do update set deleted_at = null;

  update public.ai_suggestions
  set status = 'approved', decided_at = now(), target_category_id = category
  where id = s.id;
  return category;
end;
$$;

-- Undo for an approval (the Undo notice in Review): takes the bookmark back
-- out of the category, and puts a category that the approval created, and
-- that holds nothing else, in Trash. The suggestion waits again.
create function public.undo_category_suggestion(suggestion uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s public.ai_suggestions;
begin
  select * into s from public.ai_suggestions
  where id = suggestion and kind = 'category' and status = 'approved';
  if s.id is null then
    raise exception 'That suggestion was not approved' using errcode = 'no_data_found';
  end if;

  update public.bookmark_categories set deleted_at = now()
  where bookmark_id = s.bookmark_id and category_id = s.target_category_id
    and added_by = 'ai' and deleted_at is null;

  if s.proposed_name is not null
     and exists (select 1 from public.categories c
                 where c.id = s.target_category_id and c.origin = 'ai' and c.deleted_at is null
                   and c.created_at >= s.decided_at - interval '1 second')
     and not exists (select 1 from public.bookmark_categories
                     where category_id = s.target_category_id and deleted_at is null)
     and not exists (select 1 from public.categories
                     where parent_id = s.target_category_id and deleted_at is null)
  then
    update public.categories set deleted_at = now() where id = s.target_category_id;
  end if;

  update public.ai_suggestions set status = 'pending', decided_at = null where id = s.id;
end;
$$;

-- AI daily budget --------------------------------------------------------------

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The day in UTC.
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, day)
);

create trigger ai_usage_updated_at before update on public.ai_usage
  for each row execute function public.set_updated_at();

alter table public.ai_usage enable row level security;

-- Owners can see their usage (Settings › Usage). Only the worker counts it.
create policy "Owners see their AI usage" on public.ai_usage
  for select to authenticated using (owner_id = (select auth.uid()));
