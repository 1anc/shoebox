-- Writes the whole library to the output, one line of JSON per row (spec 8.2).
-- Run with: psql -X -q -At -v ON_ERROR_STOP=1 -f jobs/backup/export.sql
--
-- The lines, in order (format version 2):
--   1. The header: when, the last migration, the owners, and each table's name
--      and columns.
--   2. One line for each row: {"table": ..., "row": {...}}.
--   3. The end: how many rows each table has. A file without it was cut off.
-- Rows are sent one by one, because one answer holding the whole library never
-- arrived from a big database (Issue 197). Postgres also can't build one above
-- 256 MB. restore.sql still reads the older one-line files (version 1).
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

-- One transaction with one view of the data, so a bookmark saved meanwhile is
-- either in every table or in none.
begin transaction isolation level repeatable read read only;
-- Stop with an error instead of waiting for good.
set local statement_timeout = '5min';
set local lock_timeout = '1min';
-- Fail, instead of quietly backing up nothing, if this account can't see every row.
set local row_security = off;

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
-- more than one loop would make this walk practically endless. (restore.sql can't
-- yet put back two tables that point at each other; there are none today.)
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
-- Makes the statements that write the lines above, and \gexec runs them in order.
select statement from (
  select 0 as part, 0 as depth, '' as relname, format(
    $q$select jsonb_build_object(
      'format', 'shoebox-backup',
      'format_version', 2,
      'created_at', now(),
      'last_migration', %s,
      'owners', (
        select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) order by u.email), '[]')
        from auth.users u
      ),
      'tables', %L::jsonb
    )::text$q$,
    case
      when to_regclass('supabase_migrations.schema_migrations') is null then 'null'
      else '(select max(version) from supabase_migrations.schema_migrations)'
    end,
    coalesce(
      jsonb_agg(jsonb_build_object('name', d.relname, 'columns', d.columns) order by d.depth, d.relname),
      '[]'
    )
  ) as statement
  from described d
  union all
  select 1, d.depth, d.relname, format(
    $q$select jsonb_build_object('table', %L, 'row', to_jsonb(r) - %L::text[])::text from public.%I r$q$,
    d.relname, d.generated::text, d.relname
  )
  from described d
  union all
  select 2, 0, '', format(
    $q$select jsonb_build_object('end', true, 'rows', jsonb_build_object(%s))::text$q$,
    string_agg(format('%L, (select count(*) from public.%I)', d.relname, d.relname), ', ')
  )
  from described d
) made
order by part, depth, relname
\gexec
commit;
