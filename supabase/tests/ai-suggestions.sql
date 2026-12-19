-- AI suggestion checks (spec 4.4: CAT-1, CAT-2; MU-1). Runs after
-- privacy.sql, which created people A and B. Each check raises an error when
-- it fails, which stops the run.

create function pg_temp.refused(statement text, code text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Should have been refused: %', statement;
exception when others then
  if sqlstate <> code then raise; end if;
end $$;

-- A has a bookmark in Baking, and categories Hobbies and Kitchen.
set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
insert into public.bookmarks (id, url, normalized_url, title, saved_via) values
  ('00000000-0000-0000-0000-00000000aeb1', 'https://bread.example/rye', 'bread.example/rye', 'Rye loaf', 'web');
insert into public.categories (id, name) values
  ('00000000-0000-0000-0000-00000000aec1', 'Baking'),
  ('00000000-0000-0000-0000-00000000aec2', 'Hobbies'),
  ('00000000-0000-0000-0000-00000000aec3', 'Kitchen');
insert into public.bookmark_categories (bookmark_id, category_id) values
  ('00000000-0000-0000-0000-00000000aeb1', '00000000-0000-0000-0000-00000000aec1');

-- People can't add suggestions themselves: only the worker does.
do $$
begin
  perform pg_temp.refused(
    $q$insert into public.ai_suggestions (kind, bookmark_id, target_category_id, confidence, model)
       values ('category', '00000000-0000-0000-0000-00000000aeb1', '00000000-0000-0000-0000-00000000aec2', 0.9, 'x')$q$,
    '42501');
end $$;

-- The worker suggests Kitchen, and a new "Sourdough" inside Hobbies, twice over.
reset role;
set role service_role;
insert into public.ai_suggestions (id, owner_id, kind, bookmark_id, target_category_id, confidence, reason, model) values
  ('00000000-0000-0000-0000-00000000aed1', '00000000-0000-0000-0000-00000000000a', 'category',
   '00000000-0000-0000-0000-00000000aeb1', '00000000-0000-0000-0000-00000000aec3', 0.8, 'A kitchen project', 'test-model');
insert into public.ai_suggestions (id, owner_id, kind, bookmark_id, proposed_name, proposed_parent_id, confidence, model) values
  ('00000000-0000-0000-0000-00000000aed2', '00000000-0000-0000-0000-00000000000a', 'category',
   '00000000-0000-0000-0000-00000000aeb1', 'Sourdough', '00000000-0000-0000-0000-00000000aec2', 0.9, 'test-model');

do $$
begin
  -- The same suggestion can't be made twice, even with other capitals.
  perform pg_temp.refused(
    $q$insert into public.ai_suggestions (owner_id, kind, bookmark_id, proposed_name, proposed_parent_id, confidence, model)
       values ('00000000-0000-0000-0000-00000000000a', 'category', '00000000-0000-0000-0000-00000000aeb1',
               ' sourdough ', '00000000-0000-0000-0000-00000000aec2', 0.9, 'x')$q$,
    '23505');
  -- A suggestion can't point at someone else's bookmark or category.
  perform pg_temp.refused(
    $q$insert into public.ai_suggestions (owner_id, kind, bookmark_id, target_category_id, confidence, model)
       values ('00000000-0000-0000-0000-00000000000b', 'category', '00000000-0000-0000-0000-00000000aeb1',
               '00000000-0000-0000-0000-00000000aec2', 0.9, 'x')$q$,
    '23503');
  -- A category suggestion needs a category, and confidence is between 0 and 1.
  perform pg_temp.refused(
    $q$insert into public.ai_suggestions (owner_id, kind, bookmark_id, confidence, model)
       values ('00000000-0000-0000-0000-00000000000a', 'category', '00000000-0000-0000-0000-00000000aeb1', 0.9, 'x')$q$,
    '23514');
  perform pg_temp.refused(
    $q$insert into public.ai_suggestions (owner_id, kind, bookmark_id, target_category_id, confidence, model)
       values ('00000000-0000-0000-0000-00000000000a', 'category', '00000000-0000-0000-0000-00000000aeb1',
               '00000000-0000-0000-0000-00000000aec2', 1.5, 'x')$q$,
    '23514');
end $$;

-- CAT-1: suggestions alone change nothing. The bookmark is still only in Baking.
do $$
begin
  if (select count(*) from public.bookmark_categories where bookmark_id = '00000000-0000-0000-0000-00000000aeb1') <> 1 then
    raise exception 'A suggestion changed the bookmark''s categories';
  end if;
end $$;

-- B sees none of A's suggestions and can't approve them.
reset role;
set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b"}', false); end $$;
do $$
begin
  if (select count(*) from public.ai_suggestions) <> 0 then raise exception 'B can see A''s suggestions'; end if;
  perform pg_temp.refused($q$select public.approve_category_suggestion('00000000-0000-0000-0000-00000000aed1')$q$, 'P0002');
end $$;

-- A skips Kitchen and approves the new Sourdough.
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
update public.ai_suggestions set status = 'rejected', decided_at = now()
  where id = '00000000-0000-0000-0000-00000000aed1';
do $$
declare
  made uuid;
begin
  -- CAT-2: approving "+ new" creates the category and adds the bookmark to it.
  made := public.approve_category_suggestion('00000000-0000-0000-0000-00000000aed2');
  if not exists (
    select 1 from public.categories
    where id = made and name = 'Sourdough' and origin = 'ai'
      and parent_id = '00000000-0000-0000-0000-00000000aec2'
  ) then raise exception 'Approving "+ new" did not create the category'; end if;
  if not exists (
    select 1 from public.bookmark_categories
    where bookmark_id = '00000000-0000-0000-0000-00000000aeb1' and category_id = made
      and added_by = 'ai' and deleted_at is null
  ) then raise exception 'Approving did not add the bookmark, marked as AI'; end if;
  -- The skipped suggestion added nothing, and Baking is untouched (CAT-1).
  if exists (select 1 from public.bookmark_categories where category_id = '00000000-0000-0000-0000-00000000aec3') then
    raise exception 'A skipped suggestion was applied';
  end if;
  if not exists (
    select 1 from public.bookmark_categories
    where bookmark_id = '00000000-0000-0000-0000-00000000aeb1'
      and category_id = '00000000-0000-0000-0000-00000000aec1' and deleted_at is null
  ) then raise exception 'Approving moved the bookmark out of Baking'; end if;
  -- A decided suggestion can't be approved again.
  perform pg_temp.refused($q$select public.approve_category_suggestion('00000000-0000-0000-0000-00000000aed2')$q$, 'P0002');
  perform pg_temp.refused($q$select public.approve_category_suggestion('00000000-0000-0000-0000-00000000aed1')$q$, 'P0002');
  -- Undo takes the bookmark back out and puts the new, empty category in Trash.
  perform public.undo_category_suggestion('00000000-0000-0000-0000-00000000aed2');
  if exists (select 1 from public.bookmark_categories where category_id = made and deleted_at is null) then
    raise exception 'Undo left the bookmark in the new category';
  end if;
  if not exists (select 1 from public.categories where id = made and deleted_at is not null) then
    raise exception 'Undo left the empty new category';
  end if;
  if (select status from public.ai_suggestions where id = '00000000-0000-0000-0000-00000000aed2') <> 'pending' then
    raise exception 'Undo did not put the suggestion back';
  end if;
  -- Approving again makes the category again.
  made := public.approve_category_suggestion('00000000-0000-0000-0000-00000000aed2');
  if not exists (select 1 from public.categories where id = made and deleted_at is null and name = 'Sourdough') then
    raise exception 'Approving again did not bring the category back';
  end if;
  -- People can't count AI calls themselves.
  perform pg_temp.refused(
    $q$insert into public.ai_usage (day, calls) values (current_date, 0)$q$, '42501');
end $$;

-- Spec 4.2: creating or renaming a category queues an icon suggestion job,
-- and only one icon suggestion per category waits at a time.
reset role;
set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a"}', false); end $$;
insert into public.categories (id, name) values ('00000000-0000-0000-0000-0000000000c9', 'Cycling');
update public.categories set name = 'Bikes' where id = '00000000-0000-0000-0000-0000000000c9';
update public.categories set pinned = true where id = '00000000-0000-0000-0000-0000000000c9';
do $$
begin
  if (select array_agg(payload->>'reason' order by created_at, payload->>'reason' desc) from public.jobs
      where type = 'suggest_icon' and payload->>'category_id' = '00000000-0000-0000-0000-0000000000c9')
     is distinct from array['insert', 'update'] then
    raise exception 'Create and rename did not each queue one icon job';
  end if;
end $$;
reset role;
set role service_role;
insert into public.ai_suggestions (owner_id, kind, category_id, value, confidence, model)
  values ('00000000-0000-0000-0000-00000000000a', 'icon', '00000000-0000-0000-0000-0000000000c9', 'bike', 1, 'x');
do $$
begin
  perform pg_temp.refused(
    $q$insert into public.ai_suggestions (owner_id, kind, category_id, value, confidence, model)
       values ('00000000-0000-0000-0000-00000000000a', 'icon', '00000000-0000-0000-0000-0000000000c9', 'bicycle', 1, 'x')$q$,
    '23505');
  -- The suggestion alone leaves the icon as it was.
  if (select icon from public.categories where id = '00000000-0000-0000-0000-0000000000c9') <> '' then
    raise exception 'An icon suggestion changed the icon';
  end if;
end $$;

reset role;
\echo 'All AI suggestion checks passed'
