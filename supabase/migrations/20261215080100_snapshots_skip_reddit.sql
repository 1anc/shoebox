-- Reddit links get no cloud copy (the owner's decision, 2026-12-18): Reddit blocks
-- GitHub's machines, so the phone makes a Reddit post's saved copy from the
-- page its hidden browser finished (spec 8.3). The batch skips them instead
-- of trying. A new migration, because the first one may already have run on
-- staging (decisions.md, 2026-12-15).

create or replace function public.snapshot_candidates()
returns table (owner_id uuid, bookmark_id uuid)
language sql
stable
set search_path = ''
as $$
  select b.owner_id, b.id
  from public.bookmarks b
  where b.deleted_at is null
    and b.url <> ''
    and b.type not in ('note', 'reddit')
    and b.normalized_url !~ '^([a-z0-9-]+\.)*(reddit\.com|redd\.it)(/|$)'
    and b.saved_via <> 'import'
    and not exists (
      select 1 from public.snapshots s where s.bookmark_id = b.id and s.kind = 'page'
    );
$$;

revoke execute on function public.snapshot_candidates() from public, anon, authenticated;
grant execute on function public.snapshot_candidates() to service_role;
