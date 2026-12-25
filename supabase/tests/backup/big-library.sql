-- Fills the backup test's library up to a real one's size: 9,000 bookmarks with
-- their import rows, 200 categories up to three deep, tags, Reddit posts and history.
-- Run by ../backup.sh. Everything is made up.
create temporary table me as select '00000000-0000-0000-0000-00000000000a'::uuid as id;

insert into public.imports (id, owner_id, source, file_name, row_count)
select '30000000-0000-0000-0000-000000000001', id, 'raindrop_csv', 'made-up.csv', 9000 from me;

insert into public.bookmarks (owner_id, url, title, description, note, saved_via, client_save_id, import_id)
select me.id, 'https://site-' || n % 700 || '.example/page/' || n, 'Page ' || n || ' "quoted" \ 🧀',
  repeat('A made-up description. ', 1 + n % 40), case when n % 9 = 0 then e'A note\nwith two lines' else '' end,
  'import', 'big-' || n, '30000000-0000-0000-0000-000000000001'
from me, generate_series(1, 9000) n;

create temporary table many as
select id, row_number() over (order by client_save_id) as n from public.bookmarks where client_save_id like 'big-%';

insert into public.import_items (owner_id, import_id, row_number, raw_row, planned, outcome, bookmark_id)
select me.id, '30000000-0000-0000-0000-000000000001', n,
  jsonb_build_object('title', 'Page ' || n, 'excerpt', repeat('A made-up excerpt. ', 60)),
  jsonb_build_object('title', 'Page ' || n, 'folder', array['One', 'Two', 'Three']), 'imported', many.id
from me, many;

insert into public.categories (owner_id, name) select me.id, 'Big ' || n from me, generate_series(1, 20) n;
insert into public.categories (owner_id, name, parent_id)
select owner_id, name || ' / ' || n, id from public.categories, generate_series(1, 3) n where name like 'Big %';
insert into public.categories (owner_id, name, parent_id)
select owner_id, name || ' / ' || n, id from public.categories, generate_series(1, 2) n where name like 'Big % / _';
-- Changing the top ones stores them after the ones inside them.
update public.categories set color = 'red' where name like 'Big %' and parent_id is null;

insert into public.bookmark_categories (owner_id, bookmark_id, category_id, added_by)
select me.id, many.id, c.id, 'import'
from me, many
join (select id, row_number() over (order by name) as n from public.categories where name like 'Big %') c
  on c.n in (1 + many.n % 200, 1 + many.n % 77);

insert into public.tags (owner_id, name) select me.id, 'tag-' || n from me, generate_series(1, 300) n;
insert into public.bookmark_tags (owner_id, bookmark_id, tag_id)
select me.id, many.id, t.id
from me, many
join (select id, row_number() over (order by name) as n from public.tags) t on t.n = 1 + many.n % 300;

insert into public.reddit_posts (owner_id, bookmark_id, reddit_id, title, body, captured_by)
select me.id, many.id, 't3_' || n, 'Post ' || n, repeat('A made-up post. ', 100), 'extension'
from me, many where n % 2 = 0;

insert into public.activity_events (owner_id, bookmark_id, event, device)
select me.id, many.id, 'opened', 'web' from me, many, generate_series(1, 2);
