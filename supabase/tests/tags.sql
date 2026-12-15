-- Tag checks (spec 4.3, MU-1). Runs after trash.sql; A and B exist.
-- Each check raises an error when it fails, which stops the run.

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;

insert into public.bookmarks (id, url, normalized_url, saved_via) values
  ('00000000-0000-0000-0000-0000000000c1', 'https://tag.example/1', 'tag.example/1', 'web'),
  ('00000000-0000-0000-0000-0000000000c2', 'https://tag.example/2', 'tag.example/2', 'web');
insert into public.tags (id, name) values
  ('00000000-0000-0000-0000-0000000000a1', 'recipe'),
  ('00000000-0000-0000-0000-0000000000a2', 'recipes'),
  ('00000000-0000-0000-0000-0000000000a3', 'to-try');
-- c1 has both spellings; c2 only "recipes", added by AI and then removed by the owner.
insert into public.bookmark_tags (bookmark_id, tag_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2');
insert into public.bookmark_tags (bookmark_id, tag_id, added_by, confidence, removed_at) values
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2', 'ai', 0.9, now());

create function pg_temp.refused(statement text, code text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Should have been refused: %', statement;
exception when others then
  if sqlstate <> code then raise; end if;
end $$;

do $$
declare n integer;
begin
  -- Names are unique ignoring capitals, never empty, and never start with #.
  perform pg_temp.refused($q$insert into public.tags (name) values (' Recipe ')$q$, '23505');
  perform pg_temp.refused($q$insert into public.tags (name) values ('  ')$q$, '23514');
  perform pg_temp.refused($q$insert into public.tags (name) values ('#bread')$q$, '23514');
  -- One link per bookmark and tag.
  perform pg_temp.refused(
    $q$insert into public.bookmark_tags (bookmark_id, tag_id) values
      ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1')$q$, '23505');
  -- Nothing is removed outright.
  with d as (delete from public.bookmark_tags returning 1) select count(*) into n from d;
  if n <> 0 then raise exception 'A tag link was hard-deleted'; end if;
  with d as (delete from public.tags returning 1) select count(*) into n from d;
  if n <> 0 then raise exception 'A tag was hard-deleted'; end if;

  -- Merge "recipes" into "recipe": c2's removed link moves (and stays
  -- removed, TAG-1); c1 already had "recipe", so its own link stays.
  if public.merge_tags('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1') <> 1 then
    raise exception 'Merge should move one link';
  end if;
  if not exists (select 1 from public.bookmark_tags
                 where bookmark_id = '00000000-0000-0000-0000-0000000000c2'
                   and tag_id = '00000000-0000-0000-0000-0000000000a1' and removed_at is not null) then
    raise exception 'A removed AI tag came back after a merge (TAG-1)';
  end if;
  if (select aliases from public.tags where id = '00000000-0000-0000-0000-0000000000a1') <> '{recipes}' then
    raise exception 'The merged name should become an alias';
  end if;
  if (select deleted_at from public.tags where id = '00000000-0000-0000-0000-0000000000a2') is null then
    raise exception 'The merged tag should be gone';
  end if;
  if (select bookmarks from public.tag_counts() where tag_id = '00000000-0000-0000-0000-0000000000a1') <> 1 then
    raise exception 'recipe should be on 1 bookmark (c2''s link is removed)';
  end if;

  -- Undo puts everything back.
  if public.unmerge_tags('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1') <> 1 then
    raise exception 'Unmerge should move one link back';
  end if;
  if (select count(*) from public.bookmark_tags where tag_id = '00000000-0000-0000-0000-0000000000a2') <> 2
     or (select aliases from public.tags where id = '00000000-0000-0000-0000-0000000000a1') <> '{}'
     or (select deleted_at from public.tags where id = '00000000-0000-0000-0000-0000000000a2') is not null then
    raise exception 'Unmerge did not put the tags back';
  end if;
  perform pg_temp.refused(
    $q$select public.merge_tags('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1')$q$,
    '23514');
end $$;

-- B sees and changes nothing of A's (MU-1).
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
insert into public.tags (id, name) values ('00000000-0000-0000-0000-0000000000b1', 'recipe');
do $$
declare n integer;
begin
  if (select count(*) from public.tags) <> 1 then raise exception 'B can see A''s tags'; end if;
  if (select count(*) from public.bookmark_tags) <> 0 then raise exception 'B can see A''s tag links'; end if;
  if (select count(*) from public.tag_counts()) <> 0 then raise exception 'B can count A''s tags'; end if;
  with u as (update public.tags set name = 'taken' where owner_id <> (select auth.uid()) returning 1)
  select count(*) into n from u;
  if n <> 0 then raise exception 'B renamed A''s tag'; end if;
  -- B can't tag A's bookmark, or tag its own bookmark with A's tag.
  perform pg_temp.refused(
    $q$insert into public.bookmark_tags (bookmark_id, tag_id) values
      ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1')$q$, '23503');
  perform pg_temp.refused(
    $q$insert into public.bookmark_tags (bookmark_id, tag_id)
       select id, '00000000-0000-0000-0000-0000000000a1' from public.bookmarks limit 1$q$, '23503');
  perform pg_temp.refused(
    $q$select public.merge_tags('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1')$q$,
    '23514');
end $$;

reset role;
\echo 'All tag checks passed'
