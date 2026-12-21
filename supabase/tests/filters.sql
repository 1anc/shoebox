-- Filter and sort checks (spec 5.2 and 5.3, FILT-2, MU-1). Runs after
-- categories.sql, with two people of its own, C and D.
-- Each check raises an error when it fails, which stops the run.

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test');

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c"}', false); end $$;

-- C has Food › Bread and Tech, and six bookmarks.
insert into public.categories (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Food'),
  ('00000000-0000-0000-0000-0000000000c3', 'Tech');
insert into public.categories (id, name, parent_id) values
  ('00000000-0000-0000-0000-0000000000c2', 'Bread', '00000000-0000-0000-0000-0000000000c1');

insert into public.bookmarks (id, url, title, type, site_name, note, saved_via, saved_at, processing_state, status) values
  ('00000000-0000-0000-0000-00000000c001', 'https://www.youtube.com/watch?v=1', 'Rye bread video', 'video', 'YouTube', '', 'web', now() - interval '1 hour', 'done', 'active'),
  ('00000000-0000-0000-0000-00000000c002', 'https://www.reddit.com/r/Breadit/comments/x/rye', 'Rye on Reddit', 'reddit', 'Reddit', 'try this', 'web', now() - interval '40 days', 'done', 'active'),
  ('00000000-0000-0000-0000-00000000c003', 'https://old.reddit.com/r/homelab/comments/y/rack', 'A rack', 'reddit', 'Reddit', '', 'web', '2021-06-01 12:00+00', 'needs_details', 'active'),
  ('00000000-0000-0000-0000-00000000c004', 'https://blog.example/apple', 'Apple pie', 'article', 'Example Blog', '', 'web', '2021-03-01 12:00+00', 'done', 'active'),
  ('00000000-0000-0000-0000-00000000c005', 'https://www.youtube.com/watch?v=2', 'Old video', 'video', 'YouTube', '', 'web', '2020-01-01 12:00+00', 'done', 'archived'),
  ('00000000-0000-0000-0000-00000000c006', '', 'A note', 'note', '', 'my own words', 'web', now() - interval '2 hours', 'done', 'active');

insert into public.bookmark_categories (bookmark_id, category_id) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000c2'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-0000000000c3'),
  ('00000000-0000-0000-0000-00000000c005', '00000000-0000-0000-0000-0000000000c3');

-- Helpers: how many bookmarks a filter shows, and one count.
create function pg_temp.n(filters jsonb, query text default '') returns integer
language sql as $$ select count(*)::integer from public.filter_bookmarks(filters, query) $$;
create function pg_temp.c(filters jsonb, facet text, value text) returns integer
language sql as $$
  select coalesce((select bookmarks from public.filter_counts(filters) f
    where f.facet = c.facet and f.value = c.value), 0)
$$;
create function pg_temp.expect(got integer, want integer, what text) returns void
language plpgsql as $$
begin
  if got is distinct from want then raise exception '%: got %, expected %', what, got, want; end if;
end $$;

do $$
begin
  -- No filters: every live, not archived bookmark.
  perform pg_temp.expect(pg_temp.n('{}'), 5, 'Library');
  perform pg_temp.expect(pg_temp.n('{"archived":true}'), 1, 'Archived');
  -- Place: the Inbox, and a category with its subcategories.
  perform pg_temp.expect(pg_temp.n('{"place":"inbox"}'), 2, 'Inbox');
  perform pg_temp.expect(pg_temp.n('{"place":"00000000-0000-0000-0000-0000000000c1"}'), 2, 'Food with Bread');
  -- Types: any of the chosen.
  perform pg_temp.expect(pg_temp.n('{"types":["video"]}'), 1, 'Videos');
  perform pg_temp.expect(pg_temp.n('{"types":["video","reddit"]}'), 3, 'Videos or Reddit');
  -- Sites, ignoring capitals; Reddit by subreddit.
  perform pg_temp.expect(pg_temp.n('{"sites":["youtube"]}'), 1, 'YouTube');
  perform pg_temp.expect(pg_temp.n('{"sites":["r/breadit"]}'), 1, 'r/Breadit');
  perform pg_temp.expect(pg_temp.n('{"sites":["r/homelab","r/Breadit"]}'), 2, 'Two subreddits');
  -- Categories: any of the chosen, with subcategories.
  perform pg_temp.expect(pg_temp.n('{"categories":["00000000-0000-0000-0000-0000000000c1"]}'), 2, 'Category Food');
  perform pg_temp.expect(pg_temp.n('{"categories":["00000000-0000-0000-0000-0000000000c2","00000000-0000-0000-0000-0000000000c3"]}'), 2, 'Bread or Tech');
  -- Dates: presets, a year and a range.
  perform pg_temp.expect(pg_temp.n('{"date":"today","tz":"Europe/Paris"}'), 2, 'Today')
    where extract(hour from now() at time zone 'Europe/Paris') >= 3;
  perform pg_temp.expect(pg_temp.n('{"date":"year"}'), 3, 'This year')
    where now() - interval '40 days' >= date_trunc('year', now());
  perform pg_temp.expect(pg_temp.n('{"date":"2021"}'), 2, 'Year 2021');
  perform pg_temp.expect(pg_temp.n('{"date":"2021-03-01..2021-03-01"}'), 1, 'One day range');
  perform pg_temp.expect(pg_temp.n('{"date":"2021-03-02..2021-12-31"}'), 1, 'Range');
  -- Toggles.
  perform pg_temp.expect(pg_temp.n('{"notes":true}'), 2, 'Has notes');
  perform pg_temp.expect(pg_temp.n('{"needs":true}'), 1, 'Needs details');
  -- Filters together, and with search words.
  perform pg_temp.expect(pg_temp.n('{"types":["reddit"],"notes":true}'), 1, 'Reddit with notes');
  perform pg_temp.expect(pg_temp.n('{"types":["video"]}', 'rye'), 1, 'Search rye, videos');
  perform pg_temp.expect(pg_temp.n('{"place":"inbox"}', 'apple'), 1, 'Search inside the Inbox');
end $$;

-- Sort (spec 5.3).
do $$
declare ids uuid[];
begin
  select array_agg(id) into ids from public.filter_bookmarks('{}', '', 'oldest');
  if ids[1] <> '00000000-0000-0000-0000-00000000c004' then raise exception 'Oldest first is wrong: %', ids; end if;
  select array_agg(id) into ids from public.filter_bookmarks('{}', '', 'newest');
  if ids[1] <> '00000000-0000-0000-0000-00000000c001' then raise exception 'Newest first is wrong: %', ids; end if;
  select array_agg(id) into ids from public.filter_bookmarks('{}', '', 'title');
  if ids[1] <> '00000000-0000-0000-0000-00000000c006' then raise exception 'Title order is wrong: %', ids; end if;
  -- Random: the same seed gives the same order.
  if (select array_agg(id) from public.filter_bookmarks('{}', '', 'random', 'a'))
     is distinct from (select array_agg(id) from public.filter_bookmarks('{}', '', 'random', 'a')) then
    raise exception 'Random order should stay the same for one seed';
  end if;
  -- While searching, Best match keeps the search's order; any other sort
  -- re-orders the matches (spec 5.3).
  select array_agg(id) into ids from public.filter_bookmarks('{}', 'rye', 'best');
  if cardinality(ids) <> 2 then raise exception 'Search rye should find 2: %', ids; end if;
  select array_agg(id) into ids from public.filter_bookmarks('{}', 'rye', 'oldest');
  if ids <> array['00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000c001']::uuid[] then
    raise exception 'Search rye, oldest first is wrong: %', ids;
  end if;
  select array_agg(id) into ids from public.filter_bookmarks('{}', 'rye', 'newest');
  if ids <> array['00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002']::uuid[] then
    raise exception 'Search rye, newest first is wrong: %', ids;
  end if;
end $$;

-- Last opened (spec 5.3): most recently opened first, then never-opened ones,
-- newest saved first.
reset role;
update public.bookmarks set last_opened_at = now() - interval '1 day' where id = '00000000-0000-0000-0000-00000000c003';
update public.bookmarks set last_opened_at = now() - interval '1 hour' where id = '00000000-0000-0000-0000-00000000c004';
set role authenticated;
do $$
declare ids uuid[];
begin
  select array_agg(id) into ids from public.filter_bookmarks('{}', '', 'opened');
  if ids <> array[
    '00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-00000000c003',
    '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c006',
    '00000000-0000-0000-0000-00000000c002'
  ]::uuid[] then raise exception 'Last opened order is wrong: %', ids; end if;
  update public.categories set sort_order = 'opened' where id = '00000000-0000-0000-0000-0000000000c1';
end $$;

-- Counts (FILT-2): each option shows what choosing it would give.
do $$
begin
  perform pg_temp.expect(pg_temp.c('{}', 'total', ''), 5, 'Total');
  perform pg_temp.expect(pg_temp.c('{}', 'types', 'video'), 1, 'Count videos');
  perform pg_temp.expect(pg_temp.c('{}', 'types', 'reddit'), 2, 'Count Reddit');
  perform pg_temp.expect(pg_temp.c('{}', 'sites', 'r/homelab'), 1, 'Count r/homelab');
  perform pg_temp.expect(pg_temp.c('{}', 'categories', '00000000-0000-0000-0000-0000000000c1'), 2, 'Count Food');
  perform pg_temp.expect(pg_temp.c('{}', 'categories', '00000000-0000-0000-0000-0000000000c3'), 1, 'Count Tech');
  perform pg_temp.expect(pg_temp.c('{}', 'notes', 'true'), 2, 'Count notes');
  perform pg_temp.expect(pg_temp.c('{}', 'needs', 'true'), 1, 'Count needs details');
  perform pg_temp.expect(pg_temp.c('{}', 'archived', 'true'), 1, 'Count archived');
  -- With Reddit chosen, another type still counts as if chosen too (any of),
  -- while the other options count inside Reddit.
  perform pg_temp.expect(pg_temp.c('{"types":["reddit"]}', 'types', 'video'), 1, 'Videos next to Reddit');
  perform pg_temp.expect(pg_temp.c('{"types":["reddit"]}', 'notes', 'true'), 1, 'Notes inside Reddit');
  perform pg_temp.expect(pg_temp.c('{"types":["reddit"]}', 'total', ''), 2, 'Total inside Reddit');
  -- A date with nothing in it still shows, with 0.
  if not exists (select 1 from public.filter_counts('{"types":["article"]}') where facet = 'date' and value = 'today' and bookmarks = 0) then
    raise exception 'Today should show 0 for articles';
  end if;
end $$;

-- Favorites and Archive are places too (spec 4.5): starred ones, and only
-- archived ones whatever the Archived filter says.
update public.bookmarks set is_favorite = true
where id in ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c005');
do $$
begin
  perform pg_temp.expect(pg_temp.n('{"place":"favorites"}'), 1, 'Favorites');
  perform pg_temp.expect(pg_temp.n('{"place":"favorites","archived":true}'), 1, 'Archived favorites');
  perform pg_temp.expect(pg_temp.n('{"place":"favorites","types":["article"]}'), 0, 'Favorite articles');
  perform pg_temp.expect(pg_temp.n('{"place":"archive"}'), 1, 'Archive');
  perform pg_temp.expect(pg_temp.n('{"place":"archive","types":["video"]}'), 1, 'Archived videos');
  perform pg_temp.expect(pg_temp.c('{"place":"archive"}', 'total', ''), 1, 'Archive total');
  -- The Favorites filter, and its count (all other filters still apply).
  perform pg_temp.expect(pg_temp.n('{"favorite":true}'), 1, 'Favorite filter');
  perform pg_temp.expect(pg_temp.n('{"favorite":true,"archived":true}'), 1, 'Archived favorites filter');
  perform pg_temp.expect(pg_temp.n('{"favorite":true,"types":["reddit"]}'), 0, 'Favorite Reddit posts');
  perform pg_temp.expect(pg_temp.c('{}', 'favorites', 'true'), 1, 'Count favorites');
  perform pg_temp.expect(pg_temp.c('{"types":["reddit"]}', 'favorites', 'true'), 0, 'Count favorites inside Reddit');
  perform pg_temp.expect(pg_temp.c('{"favorite":true}', 'total', ''), 1, 'Total with Favorites on');
  perform pg_temp.expect(pg_temp.c('{"favorite":true}', 'types', 'video'), 1, 'Videos inside Favorites');
end $$;

-- Tags (spec 4.3, 5.2): a bookmark with any chosen tag passes; links taken
-- off and removed tags don't count.
insert into public.tags (id, name) values
  ('00000000-0000-0000-0000-0000000c7a01', 'rye'),
  ('00000000-0000-0000-0000-0000000c7a02', 'pie'),
  ('00000000-0000-0000-0000-0000000c7a03', 'gone');
insert into public.bookmark_tags (bookmark_id, tag_id, removed_at) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000c7a01', null),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000c7a01', null),
  ('00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-0000000c7a01', now()),
  ('00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-0000000c7a02', null),
  ('00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-0000000c7a03', null);
update public.tags set deleted_at = now() where id = '00000000-0000-0000-0000-0000000c7a03';
do $$
begin
  perform pg_temp.expect(pg_temp.n('{"tags":["00000000-0000-0000-0000-0000000c7a01"]}'), 2, 'Tagged rye');
  perform pg_temp.expect(pg_temp.n('{"tags":["00000000-0000-0000-0000-0000000c7a01","00000000-0000-0000-0000-0000000c7a02"]}'), 3, 'Rye or pie');
  perform pg_temp.expect(pg_temp.n('{"tags":["00000000-0000-0000-0000-0000000c7a03"]}'), 0, 'A removed tag');
  perform pg_temp.expect(pg_temp.n('{"tags":["00000000-0000-0000-0000-0000000c7a01"],"types":["video"]}'), 1, 'Rye videos');
  perform pg_temp.expect(pg_temp.c('{}', 'tags', '00000000-0000-0000-0000-0000000c7a01'), 2, 'Count rye');
  perform pg_temp.expect(pg_temp.c('{"tags":["00000000-0000-0000-0000-0000000c7a02"]}', 'tags', '00000000-0000-0000-0000-0000000c7a01'), 2, 'Count rye with pie on (any of)');
  perform pg_temp.expect(pg_temp.c('{"types":["reddit"]}', 'tags', '00000000-0000-0000-0000-0000000c7a01'), 1, 'Count rye inside Reddit');
  perform pg_temp.expect(pg_temp.c('{}', 'tags', '00000000-0000-0000-0000-0000000c7a03'), 0, 'Count a removed tag');
  perform pg_temp.expect(pg_temp.c('{"tags":["00000000-0000-0000-0000-0000000c7a01"]}', 'types', 'video'), 1, 'Videos inside rye');
end $$;

-- A category remembers its sort; only known sorts are allowed.
update public.categories set sort_order = 'title' where id = '00000000-0000-0000-0000-0000000000c1';
do $$
begin
  begin
    update public.categories set sort_order = 'sideways' where id = '00000000-0000-0000-0000-0000000000c1';
    raise exception 'An unknown sort was allowed';
  exception when check_violation then null;
  end;
end $$;

-- D sees and counts nothing of C's (MU-1).
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000d"}', false); end $$;
do $$
begin
  perform pg_temp.expect(pg_temp.n('{}'), 0, 'D''s Library');
  perform pg_temp.expect(pg_temp.n('{"archived":true}'), 0, 'D''s Archive');
  perform pg_temp.expect(pg_temp.n('{"place":"archive"}'), 0, 'D''s Archive place');
  perform pg_temp.expect(pg_temp.n('{"place":"favorites"}'), 0, 'D''s Favorites');
  perform pg_temp.expect(pg_temp.n('{"place":"00000000-0000-0000-0000-0000000000c1"}'), 0, 'D opening C''s category');
  perform pg_temp.expect(pg_temp.n('{"categories":["00000000-0000-0000-0000-0000000000c1"]}'), 0, 'D filtering by C''s category');
  perform pg_temp.expect(pg_temp.n('{"tags":["00000000-0000-0000-0000-0000000c7a01"]}'), 0, 'D filtering by C''s tag');
  if exists (select 1 from public.filter_counts('{}') where bookmarks > 0) then
    raise exception 'D can count C''s bookmarks';
  end if;
end $$;

reset role;
\echo 'All filter checks passed'
