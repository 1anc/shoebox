-- Puts a backup made by export.sql back into a database, then checks it (BAK-1).
-- The backup comes in on standard input, one line of JSON per row (export.sql
-- describes the lines). Older files, with everything on one line, work too:
--   psql -X -q -1 -v ON_ERROR_STOP=1 -f jobs/backup/restore.sql < backup.json
-- Run it with -1 (one transaction): if any check fails, nothing is changed.
--
-- How it works:
--   1. Each owner in the backup is matched by email to an account in this
--      database. Their ids differ between databases (live and staging).
--      Owners with no matching account are left out and counted (not named: the
--      workflow's log is public).
--   2. The tables' own triggers are switched off until the end. They check and
--      react to one change at a time (a category must already have its parent, a
--      new category asks the AI for an icon), and these rows were checked when
--      they were first saved. Links between tables are still checked, and at the
--      end so is that linked rows belong to the same person.
--   3. The matched owners' current rows are removed, children first.
--   4. Their rows from the backup are added, parents first, under the matching
--      account. Other people's rows in this database are not touched.
--   5. For every table, the number of rows now here must equal the number in
--      the backup, or the restore stops and changes nothing.
-- A column in the backup that this database lacks also stops the restore, so
-- no data is quietly dropped. A column this database has and the backup lacks
-- gets its default value. A file that was cut off is refused.

-- Stop with an error instead of waiting for good.
set local statement_timeout = '5min';
set local lock_timeout = '1min';

create temp table backup_lines (n bigint generated always as identity, line jsonb) on commit drop;
create temp table backup_rows (table_name text, data jsonb) on commit drop;
-- The odd quote and delimiter characters never occur in JSON, so each line
-- arrives exactly as written.
\copy backup_lines (line) from pstdin with (format csv, quote e'\x01', delimiter e'\x02')

do $$
declare
  doc jsonb;
  last_line jsonb;
  t jsonb;
  tbl regclass;
  backup_columns text[];
  here_columns text[];
  missing text[];
  cols text;
  values_from text;
  expected bigint;
  actual bigint;
  skipped integer;
  link record;
  mixed boolean;
begin
  select line into doc from backup_lines order by n limit 1;
  if doc ->> 'format' is distinct from 'shoebox-backup' or (doc ->> 'format_version')::int not in (1, 2) then
    raise exception 'This file is not a Shoebox backup (format version 1 or 2).';
  end if;

  if (doc ->> 'format_version')::int = 1 then
    insert into backup_rows
    select v ->> 'name', r from jsonb_array_elements(doc -> 'tables') v, jsonb_array_elements(v -> 'rows') r;
  else
    select line into last_line from backup_lines order by n desc limit 1;
    if last_line -> 'end' is distinct from 'true'::jsonb then
      raise exception 'This backup was cut off: its last line is missing.';
    end if;
    insert into backup_rows
    select line ->> 'table', line -> 'row' from backup_lines where line ? 'row';
    for t in select value from jsonb_array_elements(doc -> 'tables') loop
      select count(*) into actual from backup_rows where table_name = t ->> 'name';
      expected := (last_line -> 'rows' ->> (t ->> 'name'))::bigint;
      if actual is distinct from expected then
        raise exception 'This backup is incomplete: table "%" should have % rows but has %.',
          t ->> 'name', expected, actual;
      end if;
    end loop;
  end if;
  analyze backup_rows;

  create temp table owner_map on commit drop as
    select (o ->> 'id')::uuid as old_id, u.id as new_id, u.email
    from jsonb_array_elements(doc -> 'owners') o
    join auth.users u on lower(u.email) = lower(o ->> 'email');

  select count(*) into skipped
  from jsonb_array_elements(doc -> 'owners') o
  where (o ->> 'id')::uuid not in (select old_id from owner_map);
  if skipped > 0 then
    raise notice 'No account here for % of the people in the backup. Their rows were left out.', skipped;
  end if;
  if not exists (select 1 from owner_map) then
    raise exception 'Nobody in the backup has an account in this database, so nothing can be restored.';
  end if;

  -- Check every table first, so a problem stops the restore before any change.
  for t in select value from jsonb_array_elements(doc -> 'tables') loop
    tbl := to_regclass(format('public.%I', t ->> 'name'));
    if tbl is null then
      raise exception 'The backup has a table "%" that this database lacks.', t ->> 'name';
    end if;
    select array_agg(attname::text) into here_columns
    from pg_attribute
    where attrelid = tbl and attnum > 0 and not attisdropped and attgenerated = '';
    if not 'owner_id' = any (here_columns) then
      raise exception 'Table "%" has no owner_id, so its rows cannot be matched to a person.', t ->> 'name';
    end if;
    select array_agg(c) into missing
    from jsonb_array_elements_text(t -> 'columns') c
    where c <> all (here_columns);
    if missing is not null then
      raise exception 'Table "%" here lacks the column(s) %, so their data would be lost.', t ->> 'name', missing;
    end if;
  end loop;

  for t in select value from jsonb_array_elements(doc -> 'tables') loop
    execute format('alter table public.%I disable trigger user', t ->> 'name');
  end loop;

  -- Remove the matched owners' rows, children first.
  for t in
    select value from jsonb_array_elements(doc -> 'tables') with ordinality e(value, n) order by n desc
  loop
    execute format(
      'delete from public.%I where owner_id in (select new_id from owner_map)', t ->> 'name'
    );
  end loop;

  -- Add the rows from the backup, parents first, and count them.
  for t in
    select value from jsonb_array_elements(doc -> 'tables') with ordinality e(value, n) order by n
  loop
    select array_agg(c) into backup_columns from jsonb_array_elements_text(t -> 'columns') c;
    select string_agg(quote_ident(c), ', '), string_agg('r.' || quote_ident(c), ', ')
    into cols, values_from from unnest(backup_columns) c;

    select count(*) into expected
    from backup_rows b
    where b.table_name = t ->> 'name' and (b.data ->> 'owner_id')::uuid in (select old_id from owner_map);

    -- One statement per table, so rows may point at each other (nested categories).
    execute format(
      'insert into public.%1$I (%2$s)
       select %3$s
       from backup_rows b
       join owner_map m on m.old_id = (b.data ->> ''owner_id'')::uuid
       cross join lateral jsonb_populate_record(
         null::public.%1$I, b.data || jsonb_build_object(''owner_id'', m.new_id)
       ) r
       where b.table_name = %4$L',
      t ->> 'name', cols, values_from, t ->> 'name'
    );

    execute format(
      'select count(*) from public.%I where owner_id in (select new_id from owner_map)', t ->> 'name'
    ) into actual;
    if actual <> expected then
      raise exception 'Table "%": the backup has % rows but % arrived.', t ->> 'name', expected, actual;
    end if;
    raise notice '%: % rows restored and checked', t ->> 'name', actual;
  end loop;

  for t in select value from jsonb_array_elements(doc -> 'tables') loop
    execute format('alter table public.%I enable trigger user', t ->> 'name');
  end loop;

  -- A row may only point at rows of the same person (the triggers' job until now).
  for link in
    select con.conrelid::regclass as child, con.confrelid::regclass as parent,
      ca.attname as child_column, pa.attname as parent_column
    from pg_constraint con
    join pg_attribute ca on ca.attrelid = con.conrelid and ca.attnum = con.conkey[1]
    join pg_attribute pa on pa.attrelid = con.confrelid and pa.attnum = con.confkey[1]
    where con.contype = 'f' and cardinality(con.conkey) = 1
      and con.connamespace = 'public'::regnamespace and con.confrelid in (
        select attrelid from pg_attribute where attname = 'owner_id' and not attisdropped
      )
      and con.conrelid in (
        select format('public.%I', v ->> 'name')::regclass from jsonb_array_elements(doc -> 'tables') v
      )
  loop
    execute format(
      'select exists (
         select 1 from %s c join %s p on p.%I = c.%I
         where c.owner_id in (select new_id from owner_map) and p.owner_id <> c.owner_id
       )', link.child, link.parent, link.parent_column, link.child_column
    ) into mixed;
    if mixed then
      raise exception 'Table "%" has a row that points at another person''s row in "%".', link.child, link.parent;
    end if;
  end loop;
end
$$;
