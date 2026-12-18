-- Loads a library (CSV on standard input: id, title, excerpt, url, folder,
-- tags, created, favorite) into a fresh test database as one person's
-- library, the way the Raindrop import would: folders become categories
-- (Unsorted becomes the Inbox), and every bookmark is saved by that person.
-- Run by golden.test.mjs as: psql -f load.sql < library.csv

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000901d', 'golden@example.test');

create temporary table raw (
  id text, title text, excerpt text, url text, folder text, tags text, created timestamptz, favorite text
);
\copy raw from pstdin with (format csv, header true, force_not_null (title, excerpt, url, folder, tags))

create temporary table owner_id as select '00000000-0000-0000-0000-00000000901d'::uuid as id;

-- Folder paths split on " / ", so "Apps / Raindrop/PKMS alt" has 2 levels.
-- Names that differ only in capitals are one category, as in the import.
create temporary table paths as
select distinct on (lower(folder)) folder, string_to_array(folder, ' / ') as parts
from raw where folder <> '' and folder <> 'Unsorted';

create temporary table cats (path text primary key, id uuid);

do $$
declare
  depth int;
  p record;
  parent uuid;
  made uuid;
begin
  for depth in 1..3 loop
    for p in
      select distinct on (lower(array_to_string(parts[1:depth], ' / ')))
        array_to_string(parts[1:depth], ' / ') as path,
        array_to_string(parts[1:depth - 1], ' / ') as parent_path,
        parts[depth] as name
      from paths where cardinality(parts) >= depth
    loop
      select c.id into parent from cats c where lower(c.path) = lower(p.parent_path);
      if not exists (select 1 from cats c where lower(c.path) = lower(p.path)) then
        insert into public.categories (owner_id, name, parent_id, origin)
        values ((select id from owner_id), p.name, case when depth = 1 then null else parent end, 'import')
        returning id into made;
        insert into cats values (p.path, made);
      end if;
    end loop;
  end loop;
end $$;

-- Each row becomes a bookmark. Its id goes in client_save_id so results can
-- be traced back to the row. normalized_url is left empty:
-- the export's duplicate rows stay separate here, as they would before the
-- duplicate finder.
insert into public.bookmarks (
  owner_id, url, original_url, title, description, type, site_name,
  client_save_id, saved_via, saved_at, processing_state, is_favorite
)
select
  (select id from owner_id), url, url, title, excerpt,
  (case
    when url ~ '^https?://([a-z]+\.)?reddit\.com/' then 'reddit'
    when url ~ '^https?://([a-z]+\.)?(youtube\.com|youtu\.be)/' then 'video'
    else 'other'
  end)::public.bookmark_type,
  coalesce(substring(url from '^https?://(?:www\.)?([^/:?#]+)'), ''),
  'golden-' || id, 'import', created, 'done', favorite = 'true'
from raw;

insert into public.bookmark_categories (owner_id, bookmark_id, category_id, added_by)
select (select id from owner_id), b.id, c.id, 'import'
from raw r
join public.bookmarks b on b.client_save_id = 'golden-' || r.id
join cats c on lower(c.path) = lower(r.folder);

analyze public.bookmarks;
