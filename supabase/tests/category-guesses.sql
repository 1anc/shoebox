-- The categories that fit a page (spec 2.1, Issue #137). All made up.
begin;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
insert into public.categories (id, owner_id, name, deleted_at) values
  ('00000000-0000-0000-0000-00000000cb01', '00000000-0000-0000-0000-0000000000f1', 'Baking', null),
  ('00000000-0000-0000-0000-00000000cb02', '00000000-0000-0000-0000-0000000000f1', 'Robots at home', null),
  ('00000000-0000-0000-0000-00000000cb03', '00000000-0000-0000-0000-0000000000f1', 'Shopping', null),
  ('00000000-0000-0000-0000-00000000cb04', '00000000-0000-0000-0000-0000000000f1', 'Gone', now()),
  ('00000000-0000-0000-0000-00000000cb05', '00000000-0000-0000-0000-0000000000f1', 'Cycling', null),
  ('00000000-0000-0000-0000-00000000cb06', '00000000-0000-0000-0000-0000000000f1', 'Coats, jackets', null),
  ('00000000-0000-0000-0000-00000000cb07', '00000000-0000-0000-0000-0000000000f1', 'Watch', null),
  ('00000000-0000-0000-0000-00000000cb09', '00000000-0000-0000-0000-0000000000f2', 'Private', null);
create temp table page (n int, owner text, category text, url text, title text, description text, what text, want text);
-- Shopping is by far the biggest and was used last. The other person's page
-- and the one in a category in Trash share every word with the page asked about.
insert into page (n, owner, category, url, title, description) values
  (1, 'f1', 'cb01', 'https://loaf.example/1', 'Rye sourdough bread for beginners', ''),
  (2, 'f1', 'cb01', 'https://loaf.example/2', 'A slow rye sourdough bread', ''),
  (3, 'f1', 'cb02', 'https://models.example/1', 'Robots that sort the laundry', 'Clever machines for your robot'),
  (4, 'f1', 'cb02', 'https://models.example/2', 'Teach a robot to fold', ''),
  (5, 'f1', 'cb04', 'https://gone.example/', 'Folding machines for tidy robots', ''),
  (6, 'f2', 'cb09', 'https://private.example/', 'Folding machines for tidy robots', '');
insert into page (n, owner, category, url, title, description) select 10 + i, 'f1', 'cb03', 'https://shop.example/' || i, 'Your new lamp number ' || i, 'Make your home brighter with the lamp'
  from generate_series(1, 30) i;
-- The pages asked about, in the Inbox unless a category is given.
insert into page values
  -- The owner's report: a site never saved before got the last used and the biggest.
  (50, 'f1', null, 'https://new.example/50', 'Laundry machines that teach themselves', 'A robot for every home', 'a new site, by its words', 'Robots at home'),
  (51, 'f1', null, 'https://other.example/51', 'Cycling along the coast', '', 'the category''s name in the title', 'Cycling'),
  (52, 'f1', null, 'https://new.example/52', 'Do rye breads and sourdoughs keep?', '', 'a word in another form', 'Baking'),
  (53, 'f1', null, 'https://new.example/easy-sourdough-bread', '', '', 'words in the address', 'Baking'),
  (54, 'f1', null, 'https://www.loaf.example/54', 'Zxqv', '', 'a known site', 'Baking'),
  (55, 'f1', null, 'https://new.example/55', 'Zxqv', '', 'nothing fits', ''),
  (56, 'f1', null, 'https://new.example/56', 'Your new and the', '', 'only common words', ''),
  (57, 'f1', null, 'https://new.example/57', 'Home', '', 'only a part of the name', ''),
  (58, 'f1', null, 'https://www.films.example/watch?v=1', 'Zxqv', '', 'an address part every page has', ''),
  (59, 'f1', null, 'https://new.example/59', $t$bread's & (rye | sourdough "<->:*' \$t$, '', 'signs that mean something in a search', 'Baking'),
  (60, 'f1', 'cb05', '', 'Try a rye sourdough', '', 'a filed note doesn''t count itself', 'Baking'),
  (61, 'f1', null, 'https://new.example/61', 'Baking, cycling, lamps, coats, a watch and shopping', '', 'at most 4, best first', 'Shopping, Baking, Cycling, Coats, jackets');
insert into public.bookmarks (id, owner_id, url, title, description, saved_via)
  select ('00000000-0000-0000-0000-00000001bb' || lpad(n::text, 2, '0'))::uuid,
         ('00000000-0000-0000-0000-0000000000' || owner)::uuid, url, title, description, 'web' from page;
insert into public.bookmark_categories (owner_id, bookmark_id, category_id, added_by, added_at)
  select ('00000000-0000-0000-0000-0000000000' || owner)::uuid,
         ('00000000-0000-0000-0000-00000001bb' || lpad(n::text, 2, '0'))::uuid,
         ('00000000-0000-0000-0000-00000000' || category)::uuid, 'user', now() + n * interval '1 minute' from page where category is not null;
grant select on page to authenticated;

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1"}', true); end $$;
set local role authenticated;
do $$
declare
  c record;
  got text;
begin
  for c in select * from page where n >= 50 order by n loop
    -- MU-1 too: nothing of the other person's, and nothing in Trash.
    select coalesce(string_agg(coalesce(k.name, '?'), ', ' order by g.place), '') into got
      from unnest(public.category_guesses(('00000000-0000-0000-0000-00000001bb' || c.n)::uuid)) with ordinality g(id, place)
      left join public.categories k on k.id = g.id;
    if got <> c.want then raise exception 'Wrong guesses for %: "%" instead of "%"', c.what, got, c.want; end if;
  end loop;
end $$;

-- Someone else's bookmark says nothing, and signed-out people can't ask.
do $$ begin
  if public.category_guesses('00000000-0000-0000-0000-00000001bb06') <> '{}' then
    raise exception 'Guesses for another person''s bookmark';
  end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.category_guesses(uuid)', 'execute') then
    raise exception 'Signed-out people can ask for guesses';
  end if;
end $$;

-- A very wordy page stays quick: 1,000 bookmarks share all of its 200 words.
insert into public.bookmarks (owner_id, url, title, description, saved_via)
  select '00000000-0000-0000-0000-0000000000f1', 'https://wordy.example/' || i, 'Wordy ' || i,
         (select string_agg('word' || chr(97 + a) || chr(97 + b), ' ') from generate_series(0, 9) a, generate_series(0, 19) b), 'web'
  from generate_series(1, 1000) i;
insert into public.bookmark_categories (owner_id, bookmark_id, category_id)
  select owner_id, id, '00000000-0000-0000-0000-00000000cb05' from public.bookmarks where url like 'https://wordy.example/%';
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1"}', true); end $$;
set local role authenticated;
set local statement_timeout = '3s';
select public.category_guesses(id) is not null as answered from public.bookmarks where url = 'https://wordy.example/1' \gset
reset role;
rollback;

\echo 'All category-guesses checks passed'
