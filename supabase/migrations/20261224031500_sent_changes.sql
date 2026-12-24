-- Which changes have arrived (Issue #168, spec 1: a change is never lost
-- without a word). The app gives every change its own id. The server writes
-- the id down before it makes the change, and what came of it afterwards, so:
--   * a change sent again after a lost connection is never made twice;
--   * the app can ask what happened to a change that got no answer, and call
--     it off if it never arrived (one that arrives later is then refused);
--   * a change sent again never overwrites a newer one to the same thing.
--
-- Only adds a table and functions: no existing data changes. Not in the
-- backup: these rows are only about requests, not about bookmarks.

create table public.sent_changes (
  -- Made by the app. Unique per person, so nobody can take up another's id.
  id uuid not null,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'done', 'called_off')),
  -- What was changed, such as 'archived', and on which bookmarks, tags or categories.
  field text not null default '',
  subjects text[] not null default '{}',
  -- When the owner made the change, by the server's clock.
  made_at timestamptz not null default now(),
  -- The server action's answer (ids and plain-English errors, never note text).
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);

create index sent_changes_made on public.sent_changes (owner_id, made_at);

create trigger sent_changes_updated_at before update on public.sent_changes
  for each row execute function public.set_updated_at();

alter table public.sent_changes enable row level security;

create policy "Owners see their sent changes" on public.sent_changes
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners add their sent changes" on public.sent_changes
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owners update their sent changes" on public.sent_changes
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "Owners clear their old sent changes" on public.sent_changes
  for delete to authenticated using (owner_id = (select auth.uid()));

-- Asks to make a change. Answers with a state:
--   'go'          nobody has made it yet: make it, then call finish_change;
--   'running'     an earlier copy is being made right now: ask again shortly;
--   'stuck'       an earlier copy started over 5 minutes ago and never finished
--                 (a cut-off function), so it may be made, or half made;
--   'done'        it was made: `result` is the answer the first copy gave;
--   'called_off'  the app gave up on it: don't make it;
--   'newer'       the same thing was changed again since: don't make it.
--                 (A newer change that was refused doesn't count.)
-- `age_ms` is how long ago the owner made the change, so clocks that differ
-- between a phone and the server don't matter. Also clears this person's rows
-- after 90 days, long after any copy of a request could still arrive.
create function public.begin_change(
  change uuid, change_field text, change_subjects text[], age_ms bigint
)
returns table (state text, result jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  made timestamptz := now() - make_interval(secs => greatest(age_ms, 0) / 1000.0);
  had public.sent_changes;
  newer boolean;
begin
  delete from public.sent_changes s
  where s.owner_id = me and s.made_at < now() - interval '90 days'
    and s.created_at < now() - interval '90 days';

  select exists (
    select 1 from public.sent_changes s
    where s.owner_id = me and s.made_at > made and s.id <> change
      and s.status <> 'called_off' and coalesce(s.result ->> 'ok', '') <> 'false'
      and s.field = change_field
      and s.subjects && change_subjects
  ) into newer;

  insert into public.sent_changes (id, owner_id, status, field, subjects, made_at)
  values (change, me, case when newer then 'called_off' else 'running' end,
          change_field, change_subjects, made)
  on conflict (owner_id, id) do nothing;
  if found then
    return query select case when newer then 'newer' else 'go' end, null::jsonb;
    return;
  end if;

  select * into had from public.sent_changes s where s.owner_id = me and s.id = change;
  return query select
    case when had.status = 'running' and had.created_at < now() - interval '5 minutes'
      then 'stuck' else had.status end,
    had.result;
end;
$$;

-- Writes down what came of a change that begin_change answered 'go' to.
create function public.finish_change(change uuid, outcome jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.sent_changes set status = 'done', result = outcome
  where owner_id = (select auth.uid()) and id = change and status = 'running';
$$;

-- What happened to a change that got no answer. If it never arrived, it is
-- called off for good, in the same step, so it can't be made later on.
-- Answers 'called_off', 'running', 'stuck' or 'done', as begin_change does.
create function public.settle_change(change uuid)
returns table (state text, result jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  insert into public.sent_changes (id, owner_id, status) values (change, me, 'called_off')
  on conflict (owner_id, id) do nothing;
  return query
    select case when s.status = 'running' and s.created_at < now() - interval '5 minutes'
             then 'stuck' else s.status end,
           s.result
    from public.sent_changes s where s.owner_id = me and s.id = change;
end;
$$;

revoke execute on function public.begin_change(uuid, text, text[], bigint) from public, anon;
revoke execute on function public.finish_change(uuid, jsonb) from public, anon;
revoke execute on function public.settle_change(uuid) from public, anon;
grant execute on function public.begin_change(uuid, text, text[], bigint) to authenticated;
grant execute on function public.finish_change(uuid, jsonb) to authenticated;
grant execute on function public.settle_change(uuid) to authenticated;
