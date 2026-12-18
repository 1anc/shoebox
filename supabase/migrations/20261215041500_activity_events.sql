-- Opens and the Save history (Issue #16, spec 2.1 and 6.2).
--
-- Opens: every time a bookmark is opened in the app, last_opened_at and
-- open_count change and an 'opened' event is kept. Rediscover ("forgotten")
-- and Insights read these later.
--
-- Save history: the first save is the bookmark itself (saved_at, saved_via),
-- so existing bookmarks already have it and nothing is copied. Each later save
-- of the same link adds a 'saved' event.
--
-- Only adds columns and a table: no existing data changes.

alter table public.bookmarks
  add column last_opened_at timestamptz,
  add column open_count integer not null default 0 check (open_count >= 0);

-- A view's "b.*" is fixed when the view is made, so the Inbox view is made
-- again to include the new columns (the Inbox can then sort by last opened).
create or replace view public.inbox_bookmarks with (security_invoker = true) as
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

-- What happened to a bookmark (architecture: activity_events). 'opened_copy'
-- and 'shared' come with Saved copy (Phase 4) and Share.
create type public.activity_event as enum ('saved', 'opened', 'opened_copy', 'shared');

create table public.activity_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bookmark_id uuid not null references public.bookmarks (id) on delete cascade,
  event public.activity_event not null,
  -- Where it happened: the phone app, the Vivaldi extension, the web app or an import.
  device public.saved_via not null,
  at timestamptz not null default now(),
  -- For a repeat save: the id the device made for that save, so a save sent
  -- twice (a lost connection) is kept once in the Save history (SAVE-10).
  client_save_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index activity_events_bookmark on public.activity_events (bookmark_id, at);
create index activity_events_owner on public.activity_events (owner_id, event, at);
create unique index activity_events_client_save_id on public.activity_events (owner_id, client_save_id)
  where client_save_id is not null;

create trigger activity_events_updated_at before update on public.activity_events
  for each row execute function public.set_updated_at();

alter table public.activity_events enable row level security;

-- People see and add their own events, only for their own bookmarks. Events
-- are a record of what happened, so nobody changes or removes them; they go
-- when their bookmark is finally deleted.
create policy "Owners see their activity" on public.activity_events
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners add their activity" on public.activity_events
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.bookmarks b
      where b.id = bookmark_id and b.owner_id = (select auth.uid())
    )
  );

-- Opening a bookmark (spec 6.2): one call updates last_opened_at and
-- open_count and keeps an 'opened' event. Runs as the caller, so Row Level
-- Security limits it to their own bookmarks. Bookmarks in Trash are skipped.
-- Returns the new open count, or null when nothing was opened.
create function public.record_open(bookmark uuid, via public.saved_via)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with opened as (
    update public.bookmarks
    set last_opened_at = now(), open_count = open_count + 1
    where id = bookmark and deleted_at is null
    returning id, owner_id, open_count
  ), kept as (
    insert into public.activity_events (owner_id, bookmark_id, event, device)
    select owner_id, id, 'opened', via from opened
  )
  select open_count from opened;
$$;

revoke execute on function public.record_open(uuid, public.saved_via) from public, anon;
grant execute on function public.record_open(uuid, public.saved_via) to authenticated;
