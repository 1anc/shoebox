-- Why a search result matched (spec 5.1). Runs after the other checks, with
-- two people of its own, E and F. Each check raises an error when it fails.

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000e', 'e@example.test'),
  ('00000000-0000-0000-0000-00000000000f', 'f@example.test');

set role authenticated;
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000e"}', false); end $$;

insert into public.bookmarks (id, url, title, description, note, type, saved_via, processing_state) values
  ('00000000-0000-0000-0000-00000000e001', 'https://tools.example.com/toolbox', 'Toolbox for teams',
   'Toolbox helps teams build internal tools, such as dashboards, admin panels, approval apps, employee wikis, and everything in between.',
   '', 'other', 'web', 'done'),
  ('00000000-0000-0000-0000-00000000e002', 'https://wiki.example.org/sourdough', 'Sourdough', '', '', 'article', 'web', 'done'),
  ('00000000-0000-0000-0000-00000000e003', 'https://example.org/wiki-guide', 'A wiki guide', '', '', 'article', 'web', 'done'),
  ('00000000-0000-0000-0000-00000000e004', 'https://example.org/bread', 'Bread', 'About wikis', 'my wiki notes', 'article', 'web', 'done');

do $$
declare
  r record;
  n integer;
begin
  -- Matched in the description: the snippet says so and marks the word.
  select * into r from public.search_snippets(array['00000000-0000-0000-0000-00000000e001']::uuid[], 'wiki');
  if r.field is distinct from 'description' then raise exception 'Toolbox should match in the description, got %', r.field; end if;
  if position(chr(57344) || 'wikis' || chr(57345) in r.snippet) = 0 then
    raise exception 'The snippet should mark "wikis": %', r.snippet;
  end if;
  -- Matched in the link only.
  select field into r from public.search_snippets(array['00000000-0000-0000-0000-00000000e002']::uuid[], 'wiki');
  if r.field is distinct from 'link' then raise exception 'Sourdough should match in the link, got %', r.field; end if;
  -- The title holds the word: no snippet needed.
  select count(*) into n from public.search_snippets(array['00000000-0000-0000-0000-00000000e003']::uuid[], 'wiki');
  if n <> 0 then raise exception 'A title match needs no snippet'; end if;
  -- The owner's own note comes before the description.
  select field into r from public.search_snippets(array['00000000-0000-0000-0000-00000000e004']::uuid[], 'wiki');
  if r.field is distinct from 'note' then raise exception 'The note should come first, got %', r.field; end if;
  -- Words split across title and description: the snippet shows the description.
  select field into r from public.search_snippets(array['00000000-0000-0000-0000-00000000e001']::uuid[], 'toolbox wiki');
  if r.field is distinct from 'description' then raise exception 'Split match should show the description, got %', r.field; end if;
end $$;

-- F sees no snippets of E's bookmarks (MU-1).
do $$ begin perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000f"}', false); end $$;
do $$
begin
  if exists (select 1 from public.search_snippets(array['00000000-0000-0000-0000-00000000e001']::uuid[], 'wiki')) then
    raise exception 'F can read E''s snippets';
  end if;
end $$;

reset role;
\echo 'All search snippet checks passed'
