-- Snapshots (Issue #28, spec 8.3): a saved copy of each new link's page, made
-- in batches by GitHub Actions (jobs/snapshots) and stored as one file in R2.
-- The table is also the batch's to-do list: each row waits, runs, and ends done
-- or failed, with its own tries and retry time, like a job (architecture
-- pattern 1). Owned by the archive module.

create type public.snapshot_kind as enum ('page', 'raindrop', 'wayback', 'extension');
create type public.snapshot_status as enum ('waiting', 'running', 'done', 'failed');

create table public.snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bookmark_id uuid not null references public.bookmarks (id) on delete cascade,
  kind public.snapshot_kind not null default 'page',
  -- The file in R2 (architecture pattern 3), its size in bytes and its SHA-256.
  storage_key text,
  size integer,
  checksum text,
  status public.snapshot_status not null default 'waiting',
  attempts integer not null default 0,
  run_after timestamptz not null default now(),
  -- Why the last try failed, in plain words. Never page text (pattern 12).
  error text,
  captured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One copy of each kind per bookmark for now. Re-capture on demand (spec 8.6,
-- a Should) will decide whether older copies are kept.
create unique index snapshots_one_per_kind on public.snapshots (bookmark_id, kind);
create index snapshots_owner on public.snapshots (owner_id);
create index snapshots_due on public.snapshots (run_after) where status = 'waiting';

create trigger snapshots_updated_at before update on public.snapshots
  for each row execute function public.set_updated_at();

alter table public.snapshots enable row level security;

-- People see their own copies (the Saved copy tab). Only the batch job, with
-- the admin key and the owner-scoped helper, adds or changes them.
create policy "Owners see their snapshots" on public.snapshots
  for select to authenticated using (owner_id = (select auth.uid()));

-- Which links need a page copy: live bookmarks with a link and no page copy
-- yet. Imported bookmarks are left out: their copies come from Raindrop first,
-- in batches the owner starts themselves (spec 8.1, Issue #29).
create function public.snapshot_candidates()
returns table (owner_id uuid, bookmark_id uuid)
language sql
stable
set search_path = ''
as $$
  select b.owner_id, b.id
  from public.bookmarks b
  where b.deleted_at is null
    and b.url <> ''
    and b.type <> 'note'
    and b.saved_via <> 'import'
    and not exists (
      select 1 from public.snapshots s where s.bookmark_id = b.id and s.kind = 'page'
    );
$$;

-- How many page copies are due now. The batch workflow asks this first and
-- stops at once when it's 0, so an idle run costs almost no GitHub minutes.
create function public.snapshots_due()
returns integer
language sql
stable
set search_path = ''
as $$
  select (
    (select count(*) from public.snapshot_candidates())
    + (select count(*) from public.snapshots
       where kind = 'page' and status = 'waiting' and run_after <= now())
    + (select count(*) from public.snapshots
       where kind = 'page' and status = 'running' and updated_at < now() - interval '1 hour')
  )::integer;
$$;

-- The batch claims up to max_pages page copies. New links get a waiting row
-- first. A row left "running" for over an hour (a run that died) is claimed
-- again. Two runs never get the same row.
create function public.claim_snapshots(max_pages integer)
returns setof public.snapshots
language plpgsql
set search_path = ''
as $$
begin
  insert into public.snapshots (owner_id, bookmark_id, kind)
  select c.owner_id, c.bookmark_id, 'page' from public.snapshot_candidates() c
  on conflict (bookmark_id, kind) do nothing;

  return query
  update public.snapshots s
  set status = 'running', attempts = s.attempts + 1, error = null
  where s.id in (
    select id from public.snapshots
    where kind = 'page'
      and ((status = 'waiting' and run_after <= now())
        or (status = 'running' and updated_at < now() - interval '1 hour'))
    order by run_after
    limit max_pages
    for update skip locked
  )
  returning s.*;
end;
$$;

revoke execute on function public.snapshot_candidates() from public, anon, authenticated;
revoke execute on function public.snapshots_due() from public, anon, authenticated;
revoke execute on function public.claim_snapshots(integer) from public, anon, authenticated;
grant execute on function public.snapshot_candidates() to service_role;
grant execute on function public.snapshots_due() to service_role;
grant execute on function public.claim_snapshots(integer) to service_role;
