-- A change is made once, or called off for good, and never over a newer one (Issue #168).

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0a1', 'changes-a@example.test'),
  ('00000000-0000-0000-0000-00000000c0b2', 'changes-b@example.test')
on conflict do nothing;

create function pg_temp.is(what text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception '%: got %, expected %', what, got, want; end if;
end $$;
create function pg_temp.i(n integer) returns uuid language sql as
  $$ select ('30000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

-- A change that says nothing about where it came from, made `age` ms ago.
create function pg_temp.go(change uuid, field text, subjects text[], age bigint) returns text
  language sql as $$ select state from public.begin_change(change, field, subjects, age, '', 0, null) $$;
create function pg_temp.ask(change uuid) returns text language sql as
  $$ select state from public.settle_change(change, null) $$;
create function pg_temp.done(change uuid) returns text language sql as
  $$ select state || result::text from public.settle_change(change, null) $$;

-- Made and answered.
create function pg_temp.made(change uuid) returns void language sql as
  $$ select public.finish_change(change, '{"ok": true}') $$;

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c0a1"}', false); end $$;
do $$
declare r record;
begin
  -- Sent twice: made once, and the second copy gets the first one's answer.
  perform pg_temp.is('first copy', pg_temp.go(pg_temp.i(1), 'archived', '{b1}', 0), 'go');
  perform pg_temp.is('second copy, meanwhile', pg_temp.go(pg_temp.i(1), 'archived', '{b1}', 0), 'running');
  perform pg_temp.is('asked, meanwhile', pg_temp.ask(pg_temp.i(1)), 'running');
  perform public.finish_change(pg_temp.i(1), '{"ok": true}');
  select * into r from public.begin_change(pg_temp.i(1), 'archived', '{b1}', 0, '', 0, null);
  perform pg_temp.is('second copy, after', r.state || r.result::text, 'done{"ok": true}');
  perform pg_temp.is('asked, after', pg_temp.done(pg_temp.i(1)), 'done{"ok": true}');

  -- Never arrived: called off, so a copy that arrives late is refused.
  perform pg_temp.is('never arrived', pg_temp.ask(pg_temp.i(2)), 'called_off');
  perform pg_temp.is('arrived late', pg_temp.go(pg_temp.i(2), 'archived', '{b2}', 60000), 'called_off');
  perform public.finish_change(pg_temp.i(2), '{"ok": true}');
  perform pg_temp.is('stays called off', pg_temp.ask(pg_temp.i(2)), 'called_off');

  -- Older than a change to the same thing: refused, and it stays refused.
  perform pg_temp.is('older', pg_temp.go(pg_temp.i(3), 'archived', '{b1}', 60000), 'newer');
  perform pg_temp.is('older, again', pg_temp.go(pg_temp.i(3), 'archived', '{b1}', 60000), 'called_off');
  -- Another field or another bookmark isn't "the same thing"; neither is a called-off change.
  -- Two bookmarks, one changed again since: made for the other one only.
  select * into r from public.begin_change(pg_temp.i(8), 'favorite', '{b1,b2}', 0, '', 0, null);
  perform pg_temp.made(pg_temp.i(8));
  select * into r from public.begin_change(pg_temp.i(9), 'favorite', '{b2,b7}', 60000, '', 0, null);
  perform pg_temp.is('partly older', r.state || r.skip::text, 'go{b2}');
  perform pg_temp.is('partly older, kept', (select subjects::text from public.sent_changes
    where id = pg_temp.i(9)), '{b7}');
  perform pg_temp.is('other field', pg_temp.go(pg_temp.i(4), 'pin', '{b1}', 60000), 'go');
  perform pg_temp.is('other bookmark', pg_temp.go(pg_temp.i(5), 'archived', '{b3}', 60000), 'go');
  perform pg_temp.is('after a called-off one', pg_temp.go(pg_temp.i(6), 'archived', '{b2}', 120000), 'go');
  -- A clock that runs ahead can't put a change in the future.
  perform pg_temp.is('negative age', pg_temp.go(pg_temp.i(7), 'note', '{b1}', -99999999), 'go');
  if (select made_at > now() from public.sent_changes where id = pg_temp.i(7)) then
    raise exception 'A change was dated in the future';
  end if;
end $$;

-- From the same browser, that browser's clock decides: the first request took
-- 5 seconds to arrive, so by the server's clock it looks newer than its Undo.
do $$
declare
  t bigint := 1000000;
begin
  perform pg_temp.is('slow request', (select state from public.begin_change(
    pg_temp.i(30), 'archived', '{b30}', 0, 'phone', t, null)), 'go');
  -- Still being made: another change to the same thing waits for it.
  perform pg_temp.is('meanwhile', pg_temp.go(pg_temp.i(36), 'archived', '{b30}', 0), 'running');
  perform pg_temp.is('left no trace', (select count(*)::text from public.sent_changes
    where id = pg_temp.i(36)), '0');
  perform pg_temp.made(pg_temp.i(30));
  perform pg_temp.is('its Undo', (select state from public.begin_change(
    pg_temp.i(31), 'archived', '{b30}', 5000, 'phone', t + 1000, null)), 'go');
  perform pg_temp.made(pg_temp.i(31));
  perform pg_temp.is('a late copy of an older one', (select state from public.begin_change(
    pg_temp.i(32), 'archived', '{b30}', 0, 'phone', t - 1000, null)), 'newer');
  -- Another browser's clock says nothing here, however far ahead it runs.
  perform pg_temp.is('another browser', (select state from public.begin_change(
    pg_temp.i(33), 'archived', '{b30}', 60000, 'computer', t * 1000, null)), 'newer');
end $$;

-- It broke off half-way.
do $$ begin
  perform pg_temp.go(pg_temp.i(34), 'pin', '{c3}', 0);
  perform public.finish_change(pg_temp.i(34), null);
  perform public.finish_change(pg_temp.i(34), 'null');
  perform pg_temp.is('broke off', pg_temp.ask(pg_temp.i(34)), 'stuck');
end $$;

-- Made while someone else was signed in: not made, not called off, not seen.
do $$
declare b uuid := '00000000-0000-0000-0000-00000000c0b2';
begin
  perform pg_temp.is('other person', (select state from public.begin_change(
    pg_temp.i(35), 'pin', '{c4}', 0, '', 0, b)), 'other_person');
  perform pg_temp.is('other person asks', (select state from public.settle_change(
    pg_temp.i(35), b)), 'other_person');
  perform pg_temp.is('left alone', (select count(*)::text from public.sent_changes
    where id = pg_temp.i(35)), '0');
end $$;

-- A newer change that was refused changed nothing, so the older one may still be made.
do $$ begin
  perform pg_temp.go(pg_temp.i(20), 'pin', '{c1}', 0);
  perform public.finish_change(pg_temp.i(20), '{"ok": false, "error": "No"}');
  perform pg_temp.is('older than a refused one', pg_temp.go(pg_temp.i(21), 'pin', '{c1}', 60000), 'go');
end $$;

-- Rows are cleared after 90 days.
reset role;
update public.sent_changes set created_at = now() - interval '91 days', made_at = now() - interval '91 days'
  where id = pg_temp.i(20);
set role authenticated;
do $$ begin
  perform pg_temp.go(pg_temp.i(22), 'pin', '{c2}', 0);
  perform pg_temp.is('old rows', (select count(*)::text from public.sent_changes where id = pg_temp.i(20)), '0');
end $$;

-- Started long ago and never finished: nobody can say whether it was made.
reset role;
update public.sent_changes set created_at = now() - interval '100 seconds' where id = pg_temp.i(5);
set role authenticated;
do $$ begin
  perform pg_temp.is('cut off', pg_temp.ask(pg_temp.i(5)), 'stuck');
  perform pg_temp.is('cut off, sent again', pg_temp.go(pg_temp.i(5), 'archived', '{b3}', 0), 'stuck');
end $$;

-- Person B: sees nothing of A's, and using A's id says nothing about A's change.
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c0b2"}', false); end $$;
do $$ begin
  perform pg_temp.is('B sees', (select count(*)::text from public.sent_changes), '0');
  perform pg_temp.is('B asks about A''s', pg_temp.ask(pg_temp.i(1)), 'called_off');
  perform public.finish_change(pg_temp.i(4), '{"ok": false}');
end $$;
reset role;
do $$ begin
  perform pg_temp.is('A''s stays', (select string_agg(status, ',' order by id) from public.sent_changes
    where owner_id = '00000000-0000-0000-0000-00000000c0a1' and id in (pg_temp.i(1), pg_temp.i(4))), 'done,running');
end $$;

-- Signed out: nothing at all.
do $$ begin perform set_config('request.jwt.claims', '', false); end $$;
set role anon;
do $$ begin
  begin
    perform public.settle_change(pg_temp.i(1), null);
    raise exception 'A signed-out visitor could ask about a change';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'All sent-changes checks passed'
