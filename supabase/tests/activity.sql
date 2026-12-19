-- Opens and Save history checks (spec 2.1 and 6.2, SAVE-8, SAVE-10, MU-1).
-- Runs after privacy.sql, which created people A and B.
-- Each check raises an error when it fails, which stops the run.

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;

insert into public.bookmarks (id, url, normalized_url, title, saved_via, saved_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'https://example.com/espresso', 'example.com/espresso',
   'Espresso grinders', 'android', '2026-01-02 08:00+00'),
  ('00000000-0000-0000-0000-0000000000e2', 'https://example.com/gone', 'example.com/gone',
   'In Trash', 'web', '2026-01-03 08:00+00');
update public.bookmarks set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000e2';

-- Helper: the block must fail with the given error code.
create function pg_temp.refused(statement text, code text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Should have been refused: %', statement;
exception when others then
  if sqlstate <> code then raise; end if;
end $$;

do $$
declare b public.bookmarks;
begin
  -- A new bookmark has never been opened.
  select * into b from public.bookmarks where id = '00000000-0000-0000-0000-0000000000e1';
  if b.open_count <> 0 or b.last_opened_at is not null then
    raise exception 'A new bookmark should start unopened';
  end if;

  -- Opening it twice counts twice and keeps two events.
  if public.record_open('00000000-0000-0000-0000-0000000000e1', 'web') <> 1 then
    raise exception 'The first open should return 1';
  end if;
  if public.record_open('00000000-0000-0000-0000-0000000000e1', 'android') <> 2 then
    raise exception 'The second open should return 2';
  end if;
  select * into b from public.bookmarks where id = '00000000-0000-0000-0000-0000000000e1';
  if b.open_count <> 2 or b.last_opened_at is null then
    raise exception 'Opens should update open_count and last_opened_at';
  end if;
  if (select count(*) from public.activity_events
      where bookmark_id = b.id and event = 'opened') <> 2 then
    raise exception 'Each open should keep an event';
  end if;
  -- The Inbox shows the open count too (it can sort by last opened).
  if (select open_count from public.inbox_bookmarks where id = b.id) <> 2 then
    raise exception 'The Inbox should show the open count';
  end if;
  -- The first save date never changes (SAVE-8).
  if b.saved_at <> '2026-01-02 08:00+00' then raise exception 'Opening changed saved_at'; end if;

  -- A bookmark in Trash isn't opened, and a made-up id does nothing.
  if public.record_open('00000000-0000-0000-0000-0000000000e2', 'web') is not null then
    raise exception 'A bookmark in Trash should not count an open';
  end if;
  if public.record_open('00000000-0000-0000-0000-0000000000ff', 'web') is not null then
    raise exception 'A missing bookmark should not count an open';
  end if;
end $$;

-- SAVE-8: saving the link again adds a dated entry; the same repeat sent twice is kept once.
insert into public.activity_events (bookmark_id, event, device, client_save_id)
values ('00000000-0000-0000-0000-0000000000e1', 'saved', 'extension', 'repeat-1');
do $$
declare n integer;
begin
  perform pg_temp.refused(
    $q$insert into public.activity_events (bookmark_id, event, device, client_save_id)
       values ('00000000-0000-0000-0000-0000000000e1', 'saved', 'extension', 'repeat-1')$q$,
    '23505');
  if (select count(*) from public.activity_events where event = 'saved') <> 1 then
    raise exception 'The Save history should have one repeat save';
  end if;
  -- Events are a record: they can't be changed or removed.
  with u as (update public.activity_events set at = now() - interval '1 year' returning 1)
  select count(*) into n from u;
  if n <> 0 then raise exception 'An event was changed'; end if;
  with d as (delete from public.activity_events where event <> 'saved' returning 1)
  select count(*) into n from d;
  if n <> 0 then raise exception 'An event was removed'; end if;
end $$;

-- B can't take back A's repeat save (checked below, as B); A can (SAVE-4 Undo).
insert into public.activity_events (bookmark_id, event, device, client_save_id)
values ('00000000-0000-0000-0000-0000000000e1', 'saved', 'android', 'repeat-2');

-- Person B sees, opens and adds nothing of A's (MU-1).
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
do $$
declare n integer;
begin
  if (select count(*) from public.activity_events) <> 0 then raise exception 'B can see A''s activity'; end if;
  if public.record_open('00000000-0000-0000-0000-0000000000e1', 'web') is not null then
    raise exception 'B opened A''s bookmark';
  end if;
  -- B can't add an event to A's bookmark, or one in A's name.
  perform pg_temp.refused(
    $q$insert into public.activity_events (bookmark_id, event, device)
       values ('00000000-0000-0000-0000-0000000000e1', 'saved', 'web')$q$,
    '42501');
  perform pg_temp.refused(
    $q$insert into public.activity_events (owner_id, bookmark_id, event, device)
       values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000e1', 'saved', 'web')$q$,
    '42501');
  with d as (delete from public.activity_events where client_save_id = 'repeat-2' returning 1)
  select count(*) into n from d;
  if n <> 0 then raise exception 'B took back A''s repeat save'; end if;
end $$;

-- A takes back their own repeat save ("Saved again · Undo"); the opens stay.
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
do $$
declare n integer;
begin
  with d as (delete from public.activity_events where client_save_id = 'repeat-2' returning 1)
  select count(*) into n from d;
  if n <> 1 then raise exception 'A could not take back their repeat save'; end if;
  if (select count(*) from public.activity_events where event = 'opened') = 0 then
    raise exception 'Opens were removed';
  end if;
end $$;
reset role;
do $$
begin
  if (select open_count from public.bookmarks where id = '00000000-0000-0000-0000-0000000000e1') <> 2 then
    raise exception 'B''s attempt changed A''s open count';
  end if;
end $$;

-- Signed out: nothing.
do $$ begin perform set_config('request.jwt.claims', '', false); end $$;
set role anon;
do $$
begin
  if (select count(*) from public.activity_events) <> 0 then raise exception 'Signed-out visitors can see activity'; end if;
  perform pg_temp.refused($q$select public.record_open('00000000-0000-0000-0000-0000000000e1', 'web')$q$, '42501');
end $$;

reset role;
\echo 'All activity checks passed'
