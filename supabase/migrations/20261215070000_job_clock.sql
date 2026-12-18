-- The job clock (Issue #61, architecture patterns 1 and 12).
--
-- Retries were only picked up when the worker next ran, which was right after
-- a save. Now Supabase Cron checks the jobs table every minute, inside the
-- database, and calls the worker's address only when a job is due. Most
-- minutes nothing is due, so nothing is called.
--
-- The worker's address and its secret are kept in Supabase Vault, never in
-- code:
-- - job_worker_secret: made here, at random, once per database. The app reads
--   it through job_worker_secret_matches(), so nobody has to copy it around.
-- - job_worker_url: the live app writes its own address with set_job_worker()
--   (apps/web/lib/jobs/clock.ts). Staging has no fixed app address, so the
--   preview check points it at the preview it is checking.
-- - job_worker_bypass: only for previews, which sit behind Vercel's sign-in
--   wall; the preview check stores Vercel's bypass code with the address.

do $$
begin
  -- Plain Postgres (the database checks in CI) has stand-ins instead.
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end $$;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'job_worker_secret') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'job_worker_secret',
      'Shared by Supabase Cron and the job worker address (Issue #61)'
    );
  end if;
end $$;

-- Whether a call to the worker carries the right secret.
create function public.job_worker_secret_matches(token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(length(token) >= 32 and token = (
    select decrypted_secret from vault.decrypted_secrets where name = 'job_worker_secret'
  ), false)
$$;

-- Where the job clock calls the worker. Only https addresses are taken.
create function public.set_job_worker(url text, bypass text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_id uuid;
  entry record;
begin
  if url !~ '^https://[^/]+/api/jobs/run$' then
    raise exception 'The worker address must be https://<host>/api/jobs/run';
  end if;
  for entry in select * from (values ('job_worker_url', url), ('job_worker_bypass', coalesce(bypass, ''))) v(name, value)
  loop
    select id into found_id from vault.secrets where name = entry.name;
    if found_id is null then
      perform vault.create_secret(entry.value, entry.name, 'The job clock''s call to the worker (Issue #61)');
    elsif (select decrypted_secret from vault.decrypted_secrets where id = found_id) is distinct from entry.value then
      perform vault.update_secret(secret_id => found_id, new_secret => entry.value);
    end if;
  end loop;
end $$;

-- A job left "running" for 5 minutes was cut off (a function timeout or a
-- crash), so it is claimed again like a due one. Otherwise it would never
-- retry. Replaces the first version from the thin-slice migration.
create or replace function public.claim_jobs(max_jobs integer)
returns setof public.jobs
language sql
set search_path = ''
as $$
  update public.jobs j
  set status = 'running', attempts = j.attempts + 1
  where j.id in (
    select id from public.jobs
    where (status = 'queued' and run_after <= now())
       or (status = 'running' and updated_at < now() - interval '5 minutes')
    order by run_after
    limit max_jobs
    for update skip locked
  )
  returning j.*;
$$;

-- Runs every minute. Calls the worker only when a job is due and an address
-- is set. Returns whether it called.
create function public.job_clock_tick()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  worker_url text;
  bypass text;
  headers jsonb;
begin
  if not exists (
    select 1 from public.jobs
    where (status = 'queued' and run_after <= now())
       or (status = 'running' and updated_at < now() - interval '5 minutes')
  ) then
    return false;
  end if;
  select decrypted_secret into worker_url from vault.decrypted_secrets where name = 'job_worker_url';
  if coalesce(worker_url, '') = '' then
    return false;
  end if;
  select decrypted_secret into bypass from vault.decrypted_secrets where name = 'job_worker_bypass';
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'job_worker_secret')
  );
  if coalesce(bypass, '') <> '' then
    headers := headers || jsonb_build_object('x-vercel-protection-bypass', bypass);
  end if;
  perform net.http_post(url => worker_url, body => '{}'::jsonb, headers => headers, timeout_milliseconds => 10000);
  return true;
end $$;

revoke execute on function public.job_worker_secret_matches(text) from public, anon, authenticated;
revoke execute on function public.set_job_worker(text, text) from public, anon, authenticated;
revoke execute on function public.job_clock_tick() from public, anon, authenticated, service_role;
grant execute on function public.job_worker_secret_matches(text) to service_role;
grant execute on function public.set_job_worker(text, text) to service_role;

do $$
begin
  perform cron.schedule('shoebox-job-clock', '* * * * *', 'select public.job_clock_tick()');
end $$;
