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

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c0a1"}', false); end $$;
do $$
declare r record;
begin
  -- Sent twice: made once, and the second copy gets the first one's answer.
  perform pg_temp.is('first copy', (select state from public.begin_change(pg_temp.i(1), 'archived', '{b1}', 0)), 'go');
  perform pg_temp.is('second copy, meanwhile', (select state from public.begin_change(pg_temp.i(1), 'archived', '{b1}', 0)), 'running');
  perform pg_temp.is('asked, meanwhile', (select state from public.settle_change(pg_temp.i(1))), 'running');
  perform public.finish_change(pg_temp.i(1), '{"ok": true}');
  select * into r from public.begin_change(pg_temp.i(1), 'archived', '{b1}', 0);
  perform pg_temp.is('second copy, after', r.state || r.result::text, 'done{"ok": true}');
  select * into r from public.settle_change(pg_temp.i(1));
  perform pg_temp.is('asked, after', r.state || r.result::text, 'done{"ok": true}');

  -- Never arrived: called off, so a copy that arrives late is refused.
  perform pg_temp.is('never arrived', (select state from public.settle_change(pg_temp.i(2))), 'called_off');
  perform pg_temp.is('arrived late', (select state from public.begin_change(pg_temp.i(2), 'archived', '{b2}', 60000)), 'called_off');
  perform public.finish_change(pg_temp.i(2), '{"ok": true}');
  perform pg_temp.is('stays called off', (select state from public.settle_change(pg_temp.i(2))), 'called_off');

  -- Older than a change to the same thing: refused, and it stays refused.
  perform pg_temp.is('older', (select state from public.begin_change(pg_temp.i(3), 'archived', '{b9,b1}', 60000)), 'newer');
  perform pg_temp.is('older, again', (select state from public.begin_change(pg_temp.i(3), 'archived', '{b9,b1}', 60000)), 'called_off');
  -- Another field or another bookmark isn't "the same thing"; neither is a called-off change.
  perform pg_temp.is('other field', (select state from public.begin_change(pg_temp.i(4), 'favorite', '{b1}', 60000)), 'go');
  perform pg_temp.is('other bookmark', (select state from public.begin_change(pg_temp.i(5), 'archived', '{b3}', 60000)), 'go');
  perform pg_temp.is('after a called-off one', (select state from public.begin_change(pg_temp.i(6), 'archived', '{b2}', 120000)), 'go');
  -- A clock that runs ahead can't put a change in the future.
  perform pg_temp.is('negative age', (select state from public.begin_change(pg_temp.i(7), 'note', '{b1}', -99999999)), 'go');
  if (select made_at > now() from public.sent_changes where id = pg_temp.i(7)) then
    raise exception 'A change was dated in the future';
  end if;
end $$;

-- A newer change that was refused changed nothing, so the older one may still be made.
do $$ begin
  perform public.begin_change(pg_temp.i(20), 'pin', '{c1}', 0);
  perform public.finish_change(pg_temp.i(20), '{"ok": false, "error": "No"}');
  perform pg_temp.is('older than a refused one', (select state from public.begin_change(pg_temp.i(21), 'pin', '{c1}', 60000)), 'go');
end $$;

-- Rows are cleared after 90 days.
reset role;
update public.sent_changes set created_at = now() - interval '91 days', made_at = now() - interval '91 days'
  where id = pg_temp.i(20);
set role authenticated;
do $$ begin
  perform public.begin_change(pg_temp.i(22), 'pin', '{c2}', 0);
  perform pg_temp.is('old rows', (select count(*)::text from public.sent_changes where id = pg_temp.i(20)), '0');
end $$;

-- Started long ago and never finished: nobody can say whether it was made.
reset role;
update public.sent_changes set created_at = now() - interval '6 minutes' where id = pg_temp.i(5);
set role authenticated;
do $$ begin
  perform pg_temp.is('cut off', (select state from public.settle_change(pg_temp.i(5))), 'stuck');
  perform pg_temp.is('cut off, sent again', (select state from public.begin_change(pg_temp.i(5), 'archived', '{b3}', 0)), 'stuck');
end $$;

-- Person B: sees nothing of A's, and using A's id says nothing about A's change.
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c0b2"}', false); end $$;
do $$ begin
  perform pg_temp.is('B sees', (select count(*)::text from public.sent_changes), '0');
  perform pg_temp.is('B asks about A''s', (select state from public.settle_change(pg_temp.i(1))), 'called_off');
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
    perform public.settle_change(pg_temp.i(1));
    raise exception 'A signed-out visitor could ask about a change';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'All sent-changes checks passed'
