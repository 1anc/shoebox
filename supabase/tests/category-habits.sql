-- The copy the phone and the Vivaldi popup guess from (spec 2.1, Issue #137).

-- The place a link is from.
do $$
declare
  example text[];
begin
  foreach example slice 1 in array array[
    ['https://www.theperfectloaf.com/levain', 'theperfectloaf.com'],
    ['http://M.Example.com:8080/a?b=1', 'example.com'],
    ['https://blog.example.com/a', 'blog.example.com'],
    ['https://www.reddit.com/r/HomeLab/comments/1abc23/my_rack/', 'r/homelab'],
    ['https://old.reddit.com/r/homelab', 'r/homelab'],
    ['https://np.reddit.com/r/homelab/s/AbCd123', 'r/homelab'],
    ['https://www.reddit.com/user/someone/comments/1abc23/', 'reddit.com'],
    ['https://notreddit.com/r/homelab', 'notreddit.com'],
    ['', '']
  ] loop
    if public.link_place(example[1]) is distinct from example[2] then
      raise exception 'Wrong place for %: %', example[1], public.link_place(example[1]);
    end if;
  end loop;
end $$;

begin;
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000e1'), ('00000000-0000-0000-0000-0000000000e2');
insert into public.categories (id, owner_id, name, deleted_at) values
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-0000000000e1', 'Bread & the bakers', null),
  ('00000000-0000-0000-0000-00000000ca02', '00000000-0000-0000-0000-0000000000e1', 'To the', null),
  ('00000000-0000-0000-0000-00000000ca03', '00000000-0000-0000-0000-0000000000e1', 'Gone', now()),
  ('00000000-0000-0000-0000-00000000ca04', '00000000-0000-0000-0000-0000000000e1', 'No Sugar', null),
  ('00000000-0000-0000-0000-00000000ca09', '00000000-0000-0000-0000-0000000000e2', 'Private', null);
-- Two in Bread and one in another category from one site. One import in Bread, one bookmark in Trash, one in a category in Trash.
insert into public.bookmarks (id, owner_id, url, saved_via, saved_at, deleted_at) values
  ('00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-0000000000e1', 'https://www.loaf.example/1', 'web', now(), null),
  ('00000000-0000-0000-0000-00000000bb02', '00000000-0000-0000-0000-0000000000e1', 'https://loaf.example/2', 'web', now(), null),
  ('00000000-0000-0000-0000-00000000bb03', '00000000-0000-0000-0000-0000000000e1', 'https://loaf.example/3', 'web', now(), null),
  ('00000000-0000-0000-0000-00000000bb04', '00000000-0000-0000-0000-0000000000e1', 'https://reddit.com/r/Bread/comments/1abc23', 'import', '2020-01-01', null),
  ('00000000-0000-0000-0000-00000000bb05', '00000000-0000-0000-0000-0000000000e1', 'https://trashed.example/', 'web', now(), now()),
  ('00000000-0000-0000-0000-00000000bb06', '00000000-0000-0000-0000-0000000000e1', 'https://gone.example/', 'web', now(), null),
  ('00000000-0000-0000-0000-00000000bb09', '00000000-0000-0000-0000-0000000000e2', 'https://private.example/', 'web', now(), null);
insert into public.bookmark_categories (owner_id, bookmark_id, category_id, added_by, added_at) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-00000000ca01', 'user', now() - interval '3 days'),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000bb02', '00000000-0000-0000-0000-00000000ca01', 'user', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000bb03', '00000000-0000-0000-0000-00000000ca02', 'user', now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000bb04', '00000000-0000-0000-0000-00000000ca01', 'import', now()),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000bb05', '00000000-0000-0000-0000-00000000ca01', 'user', now()),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000bb06', '00000000-0000-0000-0000-00000000ca03', 'user', now()),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000bb09', '00000000-0000-0000-0000-00000000ca09', 'user', now());

do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1"}', true); end $$;
set local role authenticated;
do $$
declare
  bread constant text := '00000000-0000-0000-0000-00000000ca01';
  other constant text := '00000000-0000-0000-0000-00000000ca02';
  -- Points as in category_guesses(): 10 x bookmarks here / (bookmarks from the place + 3).
  want jsonb := jsonb_build_object(
    'sites', jsonb_build_object(
      'loaf.example', jsonb_build_object(bread, 3.33, other, 1.67),
      'r/bread', jsonb_build_object(bread, 2.5)),
    -- A name with only words like 'to' and 'the' can't be recognised in a title.
    'names', jsonb_build_object(bread, '[["bread"], ["baker"]]'::jsonb,
      -- Whole names only: 'No Sugar' is not about sugar.
      '00000000-0000-0000-0000-00000000ca04', '[["sugar", "no"]]'::jsonb));
begin
  -- Also MU-1: nothing of the other person's.
  if public.category_habits() <> want then
    raise exception 'Wrong habits: %', public.category_habits();
  end if;
end $$;
rollback;

\echo 'All category-habits checks passed'
