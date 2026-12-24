-- Which changes have arrived (Issue #168, spec 1: a change is never lost
-- without a word). The app gives every change its own id. The server writes
-- the id down before it makes the change, and what came of it afterwards, so:
--   * a change sent again after a lost connection is never made twice;
--   * the app can ask what happened to a change that got no answer, and call
--     it off if it never arrived (one that arrives later is then refused);
--   * a change that arrives late never overwrites a newer one to the same thing.
--
-- Only adds a table and functions: no existing data changes. Not in the
-- backup: these rows are only about requests, not about bookmarks.

create table public.sent_changes (
  -- Made by the app. Unique per person, so nobody can take up another's id.
  id uuid not null,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'done', 'unsure', 'called_off')),
  -- What was changed, such as 'archived', and on which bookmarks, tags or categories.
  field text not null default '',
  subjects text[] not null default '{}',
  -- When the owner made the change, by the server's clock (as good as that can
  -- be known: it includes the time the request was under way).
  made_at timestamptz not null default now(),
  -- The browser or app it came from (a random id), and when it was made by that
  -- one's own clock: exact, but only comparable within the same browser.
  source text not null default '',
  source_at bigint not null default 0,
  -- The answer the app got: ids, tag and category names, and plain-English
  -- errors. Never a note's text.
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
--   'go'            nobody has made it yet: make it, then call finish_change;
--   'running'       an earlier copy, or another change to the same thing, is being
--                   made right now: ask again shortly;
--   'stuck'         an earlier copy broke off, or started over 90 seconds ago and
--                   never finished, so it may be made, or half made;
--   'done'          it was made: `result` is the answer the first copy gave;
--   'called_off'    the app gave up on it: don't make it;
--   'newer'         the same thing was changed again since: don't make it;
--   'other_person'  it was made while someone else was signed in: don't make it.
-- `skip` (with 'go') lists the subjects that were changed again since, when that
-- isn't all of them: make the change for the others only. A newer change that was
-- refused doesn't count.
-- "Newer" goes by the browser's own clock for two changes from the same browser,
-- so a slow request can't make an old change look new. Otherwise it goes by
-- `age_ms`, how long ago the owner made the change, so clocks that differ between
-- a phone and a computer don't matter.
-- Also clears this person's rows after 90 days, long after any copy of a request
-- could still arrive.
create function public.begin_change(
  change uuid, change_field text, change_subjects text[], age_ms bigint,
  from_source text, from_source_at bigint, made_by uuid default null
)
returns table (state text, result jsonb, skip text[])
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  made timestamptz := now() - make_interval(secs => greatest(age_ms, 0) / 1000.0);
  newer text[];
  replaced boolean;
begin
  if made_by <> me then
    return query select 'other_person', null::jsonb, '{}'::text[];
    return;
  end if;
  -- One at a time per person, so two that arrive together see each other.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 168));

  delete from public.sent_changes s
  where s.owner_id = me and s.made_at < now() - interval '90 days'
    and s.created_at < now() - interval '90 days';

  -- Another one to the same thing is being made right now, perhaps from another
  -- tab: which came first can only be kept by waiting for it.
  if exists (
    select 1 from public.sent_changes s
    where s.owner_id = me and s.id <> change and s.status = 'running'
      and s.created_at > now() - interval '90 seconds'
      and s.made_at > now() - interval '1 hour'
      and s.field = change_field and s.subjects && change_subjects
  ) and not exists (
    select 1 from public.sent_changes s where s.owner_id = me and s.id = change
  ) then
    return query select 'running', null::jsonb, '{}'::text[];
    return;
  end if;

  -- The hour is only so the index can be used: it is far more than a request
  -- can be under way.
  select coalesce(array_agg(distinct subject), '{}') into newer
  from public.sent_changes s, unnest(s.subjects) subject
  where s.owner_id = me and s.made_at > made - interval '1 hour' and s.id <> change
    and case when s.source = from_source and s.source <> ''
          then s.source_at > from_source_at else s.made_at > made end
    and s.status <> 'called_off' and not coalesce(s.result ? 'error', false)
    and s.field = change_field
    and subject = any (change_subjects);
  replaced := cardinality(newer) > 0 and newer @> change_subjects;

  insert into public.sent_changes
    (id, owner_id, status, field, subjects, made_at, source, source_at)
  values (change, me, case when replaced then 'called_off' else 'running' end, change_field,
          array(select unnest(change_subjects) except select unnest(newer)),
          made, from_source, from_source_at)
  on conflict (owner_id, id) do nothing;
  if found then
    return query select case when replaced then 'newer' else 'go' end, null::jsonb, newer;
    return;
  end if;
  return query select h.state, h.result, '{}'::text[] from public.settle_change(change, made_by) h;
end;
$$;

-- Writes down what came of a change that begin_change answered 'go' to. No
-- outcome: it broke off, so nobody can say whether it was made.
create function public.finish_change(change uuid, outcome jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.sent_changes
  set status = case when nullif(outcome, 'null') is null then 'unsure' else 'done' end,
      result = nullif(outcome, 'null')
  where owner_id = (select auth.uid()) and id = change and status = 'running';
$$;

-- What happened to a change that got no answer. If it never arrived, it is
-- called off for good, in the same step, so it can't be made later on.
-- Answers 'called_off', 'running', 'stuck', 'done' or 'other_person', as
-- begin_change does.
create function public.settle_change(change uuid, made_by uuid default null)
returns table (state text, result jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if made_by <> me then
    return query select 'other_person', null::jsonb;
    return;
  end if;
  insert into public.sent_changes (id, owner_id, status) values (change, me, 'called_off')
  on conflict (owner_id, id) do nothing;
  return query
    select case when s.status = 'unsure'
                  or s.status = 'running' and s.created_at < now() - interval '90 seconds'
             then 'stuck' else s.status end,
           s.result
    from public.sent_changes s where s.owner_id = me and s.id = change;
end;
$$;

revoke execute on function
  public.begin_change(uuid, text, text[], bigint, text, bigint, uuid) from public, anon;
revoke execute on function public.finish_change(uuid, jsonb) from public, anon;
revoke execute on function public.settle_change(uuid, uuid) from public, anon;
grant execute on function
  public.begin_change(uuid, text, text[], bigint, text, bigint, uuid) to authenticated;
grant execute on function public.finish_change(uuid, jsonb) to authenticated;
grant execute on function public.settle_change(uuid, uuid) to authenticated;
