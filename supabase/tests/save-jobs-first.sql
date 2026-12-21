-- A save's own jobs are claimed first, ahead of older jobs (spec 2.1, 4.4).
do $$
declare
  me uuid := '00000000-0000-0000-0000-00000000000a';
  mine uuid;
begin
  delete from public.jobs;
  insert into public.bookmarks (owner_id, url, title, saved_via)
    values (me, 'https://example.com/new-save', 'New', 'web')
    returning id into mine;
  -- An older backlog, such as an import's.
  insert into public.jobs (owner_id, type, run_after)
    select me, 'fetch_details', now() - interval '1 hour' from generate_series(1, 20);
  insert into public.jobs (owner_id, type, bookmark_id) values (me, 'fetch_details', mine);
  -- Not yet due: left alone.
  insert into public.jobs (owner_id, type, bookmark_id, run_after)
    values (me, 'suggest_categories', mine, now() + interval '1 hour');

  if (select count(*) from public.claim_bookmark_jobs(mine, 5)) <> 1 then
    raise exception 'The save''s own due job was not claimed first';
  end if;
  if (select count(*) from public.claim_bookmark_jobs(mine, 5)) <> 0 then
    raise exception 'A job was claimed twice, or one not yet due was claimed';
  end if;
  if (select count(*) from public.jobs where status = 'queued' and bookmark_id is null) <> 20 then
    raise exception 'Other jobs were touched';
  end if;
  delete from public.jobs;
  delete from public.bookmarks where id = mine;
end $$;

-- Signed-in people can't claim jobs.
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
set role authenticated;
do $$
begin
  perform public.claim_bookmark_jobs(gen_random_uuid(), 5);
  raise exception 'A signed-in person could claim jobs';
exception when insufficient_privilege then null;
end $$;
reset role;
do $$ begin perform set_config('request.jwt.claims', '', false); end $$;

\echo 'All save-jobs-first checks passed'
