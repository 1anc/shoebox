-- Writes the whole library as one line of JSON to the output (spec 8.2).
-- Run with: psql -X -q -At -v ON_ERROR_STOP=1 -f jobs/backup/export.sql
--
-- Every table in the public schema is included, parents before children, so a
-- restore can put rows back in the same order. Left out:
--   - jobs: the background-work queue. It only holds work in progress, and a
--     restored copy would make the worker redo old work.
--   - sent_changes: which requests from the app have arrived. It says nothing
--     about the library itself.
--   - generated columns (such as the search index): the database rebuilds them.
-- The owners list (id and email) lets a restore match each owner to the same
-- person in another database, where their id is different.
--
-- This reads every person's rows. It is the one admin-level read outside the
-- owner-scoped helper, and it runs only in the backup workflow, never in the app
-- (decisions.md, 2026-12-15).

-- Stop with an error instead of waiting for good: a client that is cut off
-- leaves its query running in the database.
set statement_timeout = '5min';
set lock_timeout = '1min';

with recursive
skipped(name) as (values ('jobs'), ('sent_changes')),
tabs as (
  select c.oid, c.relname
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and not c.relispartition
    and c.relname not in (select name from skipped)
),
-- Links from a child table to the parent tables it points at.
links as (
  select con.conrelid as child, con.confrelid as parent
  from pg_constraint con
  where con.contype = 'f'
    and con.conrelid <> con.confrelid
    and con.conrelid in (select oid from tabs)
    and con.confrelid in (select oid from tabs)
),
-- How deep each table sits below the tables it depends on. "union" keeps each
-- table once per depth: with "union all", tables that point at each other in
-- more than one loop would make this walk practically endless.
levels(oid, depth) as (
  select oid, 0 from tabs
  union
  select l.child, lv.depth + 1
  from levels lv
  join links l on l.parent = lv.oid
  where lv.depth < 50
),
ordered as (
  select t.oid, t.relname, max(lv.depth) as depth
  from tabs t
  join levels lv on lv.oid = t.oid
  group by t.oid, t.relname
),
described as (
  select
    o.relname,
    o.depth,
    (
      select coalesce(array_agg(a.attname::text order by a.attnum), '{}')
      from pg_attribute a
      where a.attrelid = o.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    ) as columns,
    (
      select coalesce(array_agg(a.attname::text), '{}')
      from pg_attribute a
      where a.attrelid = o.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated <> ''
    ) as generated
  from ordered o
)
select format(
  $q$select jsonb_build_object(
    'format', 'shoebox-backup',
    'format_version', 1,
    'created_at', now(),
    'last_migration', %s,
    'owners', (
      select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) order by u.email), '[]')
      from auth.users u
    ),
    'tables', jsonb_build_array(%s)
  )::text$q$,
  case
    when to_regclass('supabase_migrations.schema_migrations') is null then 'null'
    else '(select max(version) from supabase_migrations.schema_migrations)'
  end,
  coalesce(
    string_agg(
      format(
        $t$jsonb_build_object(
          'name', %L,
          'columns', %L::jsonb,
          'rows', (select coalesce(jsonb_agg(to_jsonb(r) - %L::text[]), '[]') from public.%I r)
        )$t$,
        d.relname,
        to_jsonb(d.columns)::text,
        d.generated::text,
        d.relname
      ),
      ', ' order by d.depth, d.relname
    ),
    ''
  )
)
from described d
\gexec
