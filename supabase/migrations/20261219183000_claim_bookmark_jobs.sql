-- The worker started by a save runs that bookmark's own jobs first
-- (spec 2.1, 4.4). claim_jobs takes the oldest due jobs of everyone, so
-- after a big import, or on staging where every preview shares one queue,
-- a new save's details and AI suggestions waited behind hundreds of other
-- jobs and never reached the open save sheet.
create function public.claim_bookmark_jobs(p_bookmark_id uuid, max_jobs integer)
returns setof public.jobs
language sql
set search_path = ''
as $$
  update public.jobs j
  set status = 'running', attempts = j.attempts + 1
  where j.id in (
    select id from public.jobs
    where bookmark_id = p_bookmark_id and status = 'queued' and run_after <= now()
    order by run_after
    limit max_jobs
    for update skip locked
  )
  returning j.*;
$$;

revoke execute on function public.claim_bookmark_jobs(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_bookmark_jobs(uuid, integer) to service_role;
