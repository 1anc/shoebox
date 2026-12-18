-- Puts a backup made by export.sql back into a database, then checks it (BAK-1).
-- The backup JSON comes in on standard input:
--   psql -X -q -1 -v ON_ERROR_STOP=1 -f jobs/backup/restore.sql < backup.json
-- Run it with -1 (one transaction): if any check fails, nothing is changed.
--
-- How it works:
--   1. Each owner in the backup is matched by email to an account in this
--      database. Their ids differ between databases (live and staging).
--      Owners with no matching account are left out and listed.
--   2. The matched owners' current rows are removed, children first.
--   3. Their rows from the backup are added, parents first, under the matching
--      account. Other people's rows in this database are not touched.
--   4. For every table, the number of rows now here must equal the number in
--      the backup, or the restore stops and changes nothing.
-- A column in the backup that this database lacks also stops the restore, so
-- no data is quietly dropped. A column this database has and the backup lacks
-- gets its default value.

create temp table backup_file (doc jsonb) on commit drop;
-- One line of JSON; the odd quote and delimiter characters never occur in it,
-- so the line arrives exactly as written.
\copy backup_file from pstdin with (format csv, quote e'\x01', delimiter e'\x02')

do $$
declare
  doc jsonb;
  t jsonb;
  tbl regclass;
  backup_columns text[];
  here_columns text[];
  missing text[];
  cols text;
  expected bigint;
  actual bigint;
  skipped text;
begin
  select b.doc into strict doc from backup_file b;
  if doc ->> 'format' is distinct from 'shoebox-backup' or (doc ->> 'format_version')::int <> 1 then
    raise exception 'This file is not a Shoebox backup (format version 1).';
  end if;

  create temp table owner_map on commit drop as
    select (o ->> 'id')::uuid as old_id, u.id as new_id, u.email
    from jsonb_array_elements(doc -> 'owners') o
    join auth.users u on lower(u.email) = lower(o ->> 'email');

  select string_agg(o ->> 'email', ', ') into skipped
  from jsonb_array_elements(doc -> 'owners') o
  where (o ->> 'id')::uuid not in (select old_id from owner_map);
  if skipped is not null then
    raise notice 'No account here for: %. Their rows were left out.', skipped;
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
    select string_agg(quote_ident(c), ', ') into cols from unnest(backup_columns) c;

    select count(*) into expected
    from jsonb_array_elements(t -> 'rows') r
    where (r ->> 'owner_id')::uuid in (select old_id from owner_map);

    if expected > 0 then
      execute format(
        'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_recordset(null::public.%1$I, $1)',
        t ->> 'name', cols
      )
      using (
        select jsonb_agg(r || jsonb_build_object('owner_id', m.new_id))
        from jsonb_array_elements(t -> 'rows') r
        join owner_map m on m.old_id = (r ->> 'owner_id')::uuid
      );
    end if;

    execute format(
      'select count(*) from public.%I where owner_id in (select new_id from owner_map)', t ->> 'name'
    ) into actual;
    if actual <> expected then
      raise exception 'Table "%": the backup has % rows but % arrived.', t ->> 'name', expected, actual;
    end if;
    raise notice '%: % rows restored and checked', t ->> 'name', actual;
  end loop;
end
$$;
