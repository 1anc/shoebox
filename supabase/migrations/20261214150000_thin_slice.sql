-- Thin saving slice (Issue #5): bookmarks and the job queue.
-- Only the columns the slice needs. The rest of the data model in
-- docs/architecture.md arrives in later migrations, column by column.

-- Keeps updated_at current on every change (architecture pattern 9).
create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Fixed lists, as database types so the generated TypeScript types know them.
create type public.bookmark_type as enum ('article', 'video', 'image', 'pdf', 'reddit', 'note', 'other');
create type public.bookmark_status as enum ('active', 'archived');
create type public.saved_via as enum ('android', 'extension', 'web', 'import');
create type public.processing_state as enum ('pending', 'done', 'needs_details');
create type public.job_type as enum ('fetch_details');
create type public.job_status as enum ('queued', 'running', 'done', 'failed');

-- Bookmarks ------------------------------------------------------------------

create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The cleaned link (empty for text notes), the link exactly as shared, and
  -- the form used to spot duplicates.
  url text not null default '',
  original_url text not null default '',
  normalized_url text not null default '',
  title text not null default '',
  description text not null default '',
  note text not null default '',
  type public.bookmark_type not null default 'other',
  site_name text not null default '',
  -- Made on the device, so a save sent twice is recognised (SAVE-10).
  client_save_id text,
  status public.bookmark_status not null default 'active',
  saved_via public.saved_via not null,
  saved_at timestamptz not null default now(),
  processing_state public.processing_state not null default 'pending',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- What search looks in. Title counts most, then description and note, then the link.
  search tsvector generated always as (
    setweight(to_tsvector('simple', title), 'A')
    || setweight(to_tsvector('simple', description || ' ' || note), 'B')
    || setweight(to_tsvector('simple', site_name || ' ' || url), 'C')
  ) stored
);

create unique index bookmarks_client_save_id on public.bookmarks (owner_id, client_save_id)
  where client_save_id is not null;
-- One live bookmark per link per person (SAVE-4). Text notes have no link.
create unique index bookmarks_one_per_link on public.bookmarks (owner_id, normalized_url)
  where deleted_at is null and normalized_url <> '';
create index bookmarks_library on public.bookmarks (owner_id, saved_at desc)
  where deleted_at is null;
create index bookmarks_search on public.bookmarks using gin (search);

create trigger bookmarks_updated_at before update on public.bookmarks
  for each row execute function public.set_updated_at();

alter table public.bookmarks enable row level security;

create policy "Owners see their bookmarks" on public.bookmarks
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners add their bookmarks" on public.bookmarks
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owners change their bookmarks" on public.bookmarks
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
-- No delete policy: bookmarks go to Trash (deleted_at), never straight out.

-- Jobs (architecture pattern 1) ---------------------------------------------

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type public.job_type not null,
  bookmark_id uuid references public.bookmarks (id) on delete cascade,
  payload jsonb not null default '{}',
  status public.job_status not null default 'queued',
  attempts integer not null default 0,
  run_after timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index jobs_due on public.jobs (run_after) where status = 'queued';

create trigger jobs_updated_at before update on public.jobs
  for each row execute function public.set_updated_at();

alter table public.jobs enable row level security;

-- People see their own jobs (Settings › Background work) and queue them when
-- they save. Only the worker changes them.
create policy "Owners see their jobs" on public.jobs
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners queue their jobs" on public.jobs
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and (bookmark_id is null or exists (
      select 1 from public.bookmarks b
      where b.id = bookmark_id and b.owner_id = (select auth.uid())
    ))
  );

-- The worker claims due jobs. Two workers never get the same job.
create function public.claim_jobs(max_jobs integer)
returns setof public.jobs
language sql
set search_path = ''
as $$
  update public.jobs j
  set status = 'running', attempts = j.attempts + 1
  where j.id in (
    select id from public.jobs
    where status = 'queued' and run_after <= now()
    order by run_after
    limit max_jobs
    for update skip locked
  )
  returning j.*;
$$;

revoke execute on function public.claim_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_jobs(integer) to service_role;

-- Search ---------------------------------------------------------------------

-- Each word matches as a prefix ("sourd" finds "sourdough"). Runs as the
-- caller, so Row Level Security limits it to their own bookmarks.
create function public.search_bookmarks(query text, max_results integer default 50)
returns setof public.bookmarks
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select to_tsquery('simple', string_agg(quote_literal(word) || ':*', ' & ')) as tsq
    from regexp_split_to_table(lower(trim(query)), '[^[:alnum:]]+') as word
    where word <> ''
  )
  select b.*
  from public.bookmarks b, q
  where q.tsq is not null and b.deleted_at is null and b.search @@ q.tsq
  order by ts_rank(b.search, q.tsq) desc, b.saved_at desc
  limit max_results;
$$;
