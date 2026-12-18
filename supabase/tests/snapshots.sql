-- Snapshot checks (Issue #28, spec 8.3): which links get a page copy, claims,
-- and privacy (MU-1). Each check raises an error when it fails.

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'c1@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'c2@example.test')
on conflict do nothing;

insert into public.bookmarks (id, owner_id, url, normalized_url, type, saved_via, deleted_at) values
  -- A new link: gets a copy.
  ('00000000-0000-0000-0000-000000005a01', '00000000-0000-0000-0000-0000000000c1',
   'https://example.com/a', 'example.com/a', 'article', 'web', null),
  -- Another person's new link: gets a copy too, under its own owner.
  ('00000000-0000-0000-0000-000000005a02', '00000000-0000-0000-0000-0000000000c2',
   'https://example.com/b', 'example.com/b', 'article', 'android', null),
  -- A text note, an imported link and a link in Trash: no copy.
  ('00000000-0000-0000-0000-000000005a03', '00000000-0000-0000-0000-0000000000c1',
   '', '', 'note', 'web', null),
  ('00000000-0000-0000-0000-000000005a04', '00000000-0000-0000-0000-0000000000c1',
   'https://example.com/c', 'example.com/c', 'article', 'import', null),
  ('00000000-0000-0000-0000-000000005a05', '00000000-0000-0000-0000-0000000000c1',
   'https://example.com/d', 'example.com/d', 'article', 'web', now()),
  -- Reddit links: the phone makes their copy, so the cloud skips them.
  ('00000000-0000-0000-0000-000000005a06', '00000000-0000-0000-0000-0000000000c1',
   'https://www.reddit.com/r/Sourdough/comments/abc/', 'reddit.com/r/sourdough/comments/abc', 'reddit', 'web', null),
  ('00000000-0000-0000-0000-000000005a07', '00000000-0000-0000-0000-0000000000c1',
   'https://old.reddit.com/r/x/comments/def/', 'old.reddit.com/r/x/comments/def', 'other', 'web', null);

-- People can't call the batch's functions or add copies themselves.
set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1"}', false); end $$;
do $$
begin
  begin
    perform public.claim_snapshots(5);
    raise exception 'A signed-in person could claim snapshots';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.snapshots_due();
    raise exception 'A signed-in person could count everyone''s snapshots';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.snapshots (bookmark_id, storage_key)
    values ('00000000-0000-0000-0000-000000005a01', 'x');
    raise exception 'A signed-in person could add a snapshot';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The batch: two links are due, and each is claimed once.
reset role;
set role service_role;
do $$
declare claimed integer;
begin
  if public.snapshots_due() < 2 then
    raise exception 'Expected at least 2 due copies, got %', public.snapshots_due();
  end if;
  select count(*) into claimed from public.claim_snapshots(100)
  where bookmark_id in ('00000000-0000-0000-0000-000000005a01', '00000000-0000-0000-0000-000000005a02');
  if claimed <> 2 then raise exception 'Expected to claim 2 copies, got %', claimed; end if;
  if exists (
    select 1 from public.snapshots where bookmark_id in (
      '00000000-0000-0000-0000-000000005a03', '00000000-0000-0000-0000-000000005a04',
      '00000000-0000-0000-0000-000000005a05', '00000000-0000-0000-0000-000000005a06',
      '00000000-0000-0000-0000-000000005a07')
  ) then
    raise exception 'A note, an imported link, a link in Trash or a Reddit link was queued for a copy';
  end if;
  if exists (select 1 from public.claim_snapshots(100)
             where bookmark_id in ('00000000-0000-0000-0000-000000005a01', '00000000-0000-0000-0000-000000005a02')) then
    raise exception 'A copy was claimed twice';
  end if;
  if (select owner_id from public.snapshots where bookmark_id = '00000000-0000-0000-0000-000000005a02')
     <> '00000000-0000-0000-0000-0000000000c2' then
    raise exception 'A copy got the wrong owner';
  end if;
end $$;

-- A run that died: its row is claimed again after an hour, with one more try.
reset role;
alter table public.snapshots disable trigger snapshots_updated_at;
update public.snapshots set updated_at = now() - interval '2 hours'
where bookmark_id = '00000000-0000-0000-0000-000000005a01';
alter table public.snapshots enable trigger snapshots_updated_at;
set role service_role;
do $$
declare tries integer;
begin
  select attempts into tries from public.claim_snapshots(100)
  where bookmark_id = '00000000-0000-0000-0000-000000005a01';
  if tries is distinct from 2 then raise exception 'A stuck copy was not claimed again (tries %)', tries; end if;
end $$;

-- Each person sees only their own copies (MU-1).
reset role;
set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2"}', false); end $$;
do $$
declare n integer;
begin
  if exists (select 1 from public.snapshots where owner_id <> '00000000-0000-0000-0000-0000000000c2') then
    raise exception 'Someone can see another person''s snapshots';
  end if;
  if not exists (select 1 from public.snapshots) then
    raise exception 'A person cannot see their own snapshot';
  end if;
  with u as (update public.snapshots set storage_key = 'taken' returning 1) select count(*) into n from u;
  if n <> 0 then raise exception 'A person changed a snapshot directly'; end if;
end $$;

reset role;
\echo 'All snapshot checks passed'
