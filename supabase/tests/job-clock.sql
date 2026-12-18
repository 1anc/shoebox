-- The job clock (Issue #61): calls the worker only when a job is due, only
-- with an address set, and with the shared secret. Runs after privacy.sql.

do $$
declare secret text;
begin
  -- Nothing to call yet: no address.
  delete from public.jobs;
  if public.job_clock_tick() then raise exception 'Called the worker with no address set'; end if;

  -- Only the worker's https address is accepted.
  begin
    perform public.set_job_worker('http://example.com/api/jobs/run');
    raise exception 'Took an http address';
  exception when raise_exception then
    if sqlerrm not like 'The worker address%' then raise; end if;
  end;
  perform public.set_job_worker('https://shoebox.example/api/jobs/run');

  -- Nothing due: no call.
  if public.job_clock_tick() then raise exception 'Called the worker with nothing due'; end if;
  insert into public.jobs (owner_id, type, run_after)
  values ('00000000-0000-0000-0000-00000000000a', 'fetch_details', now() + interval '1 hour');
  if public.job_clock_tick() then raise exception 'Called the worker for a job not yet due'; end if;

  -- A due retry: one call, carrying the secret, without a bypass code.
  update public.jobs set run_after = now() - interval '1 second';
  if not public.job_clock_tick() then raise exception 'Did not call the worker for a due job'; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'job_worker_secret';
  if length(secret) < 32 then raise exception 'The worker secret is too short'; end if;
  if (select count(*) from net.calls where url = 'https://shoebox.example/api/jobs/run'
      and headers ->> 'Authorization' = 'Bearer ' || secret
      and not headers ? 'x-vercel-protection-bypass') <> 1 then
    raise exception 'The worker call is wrong: %', (select jsonb_agg(c) from net.calls c);
  end if;

  -- A preview address with Vercel's bypass code.
  perform public.set_job_worker('https://preview.example/api/jobs/run', 'bypass-code');
  perform public.job_clock_tick();
  if (select headers ->> 'x-vercel-protection-bypass' from net.calls order by id desc limit 1) <> 'bypass-code' then
    raise exception 'The bypass code was not sent';
  end if;
  if (select count(*) from vault.secrets where name = 'job_worker_url') <> 1 then
    raise exception 'The address was stored twice';
  end if;

  -- The secret check.
  if not public.job_worker_secret_matches(secret) then raise exception 'The right secret was refused'; end if;
  if public.job_worker_secret_matches('wrong') or public.job_worker_secret_matches(null)
     or public.job_worker_secret_matches('') then
    raise exception 'A wrong secret was accepted';
  end if;

  -- It runs every minute.
  if (select schedule from cron.job where jobname = 'shoebox-job-clock') <> '* * * * *' then
    raise exception 'The job clock is not scheduled every minute';
  end if;

  -- A job cut off while running is claimed again after 5 minutes.
  update public.jobs set status = 'running', run_after = now() + interval '1 day';
  alter table public.jobs disable trigger jobs_updated_at;
  update public.jobs set updated_at = now() - interval '6 minutes';
  alter table public.jobs enable trigger jobs_updated_at;
  if (select count(*) from public.claim_jobs(5)) <> 1 then raise exception 'A stuck job was not claimed again'; end if;
  if (select count(*) from public.claim_jobs(5)) <> 0 then raise exception 'A running job was claimed twice'; end if;
  delete from public.jobs;
end $$;

-- Signed-in people can't read the secret, move the worker or run the clock.
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
set role authenticated;
do $$
begin
  begin
    perform public.job_worker_secret_matches('x');
    raise exception 'A signed-in person could test the worker secret';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_job_worker('https://evil.example/api/jobs/run');
    raise exception 'A signed-in person could move the worker';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.job_clock_tick();
    raise exception 'A signed-in person could run the clock';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin perform set_config('request.jwt.claims', '', false); end $$;

\echo 'All job clock checks passed'
