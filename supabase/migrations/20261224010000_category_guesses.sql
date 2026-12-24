-- Category guesses for one page (spec 2.1, Issue #137), from the page's own
-- words as well as its site. category_habits() only knows sites, so a page from
-- a site never saved before got the last used and the biggest categories, which
-- have nothing to do with it. That function stays, for the phone and the Vivaldi
-- popup to keep a copy of and guess offline (the next part of the Issue).

-- A word as it is compared: 'agents' and 'agent' are the same word.
create function public.word_key(word text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when length(word) > 4 and word like '%s' and word not like '%ss'
    then left(word, -1) else word end;
$$;

-- The words of a text that say something about it: no numbers, web addresses
-- or words like 'the' and 'your'.
create function public.telling_words(words text[])
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(distinct public.word_key(w)), '{}')
  from unnest(words) w
  where w ~ '^[[:alpha:]][[:alnum:]]+$'
    and w not in ('com', 'www', 'http', 'https', 'html', 'php', 'index')
    and to_tsvector('pg_catalog.english', w) <> ''::tsvector;
$$;

-- The categories that fit a bookmark, best first, at most 4, none when nothing
-- fits. Each category gets points for
--   words  each word of the page that its other bookmarks have more often than
--          bookmarks in general do, so a big category gets nothing for being
--          big; a rare word counts for more, and a word only one bookmark
--          there has counts for half
--   name   4 when its whole name (or a whole part, as in 'Coats, jackets') is
--          in the title or address, 2 when it is only in the description or note
--   site   up to 10, by how much of the same site or subreddit is in it
-- The first needs 1.5 points, each next one 2.5 and half of the best one's.
-- Weaker ones are left out: the last used or biggest categories never fill the
-- gap. The numbers come from replaying real saves (docs/decisions/, 2026-12-24).
-- The bookmark's own categories count for nothing. Runs as the caller, so Row
-- Level Security applies; someone else's bookmark gives an empty list.
create function public.category_guesses(bookmark uuid)
returns uuid[]
language sql
stable
security invoker
set search_path = ''
as $$
  -- The materialized steps are worked out once each: without that, a wordy page
  -- took minutes.
  with asked as (
    -- Cut to size, so a very wordy page or a very long address stays fast.
    select left(b.url, 500) as link, left(b.title, 1000) as title,
           left(concat_ws(' ', b.note, b.description), 2000) as description
    from public.bookmarks b where b.id = bookmark
  ), heading as materialized (
    -- The title and the link's path, without path parts that every page of a
    -- site has: '/watch' (YouTube), '/item' (Hacker News), '/en/'.
    select link, description, concat_ws(' ', title, regexp_replace(regexp_replace(
             substring(link from '^https?://[^/]+/([^?#]*)'),
             '(^|/)(watch|item|en|de)(?=/|$)', ' ', 'gi'), '[^[:alnum:]]+', ' ', 'g')) as text
    from asked
  ), page as materialized (
    select public.link_place(link) as place,
           public.telling_words(tsvector_to_array(to_tsvector('pg_catalog.simple', text))) as head,
           public.telling_words(tsvector_to_array(to_tsvector('pg_catalog.simple',
             concat_ws(' ', text, description)))) as words
    from heading
  ), forms as materialized (
    select w as word, form
    from page, unnest(page.words) w, unnest(array[w, w || 's']) form
    where public.word_key(form) = w
  ), query as materialized (
    select string_agg(quote_literal(form), ' | ')::tsquery as any_word from forms
  ), used as materialized (
    select bc.category_id, bc.bookmark_id,
           -- The quick look first, because link_place on every bookmark is slow.
           case when page.place = '' or strpos(lower(b.url), page.place) = 0 then false
             else public.link_place(b.url) = page.place end as same_place,
           case when b.search @@ query.any_word then b.search end as search
    from public.bookmark_categories bc
    join public.categories c on c.id = bc.category_id and c.deleted_at is null
    join public.bookmarks b on b.id = bc.bookmark_id and b.deleted_at is null
    cross join page cross join query
    where bc.deleted_at is null and b.id <> bookmark
  ), shared as materialized (
    select distinct u.category_id, u.bookmark_id, f.word
    from used u
    cross join lateral unnest(tsvector_to_array(u.search)) l(lexeme)
    join forms f on f.form = l.lexeme
    where u.search is not null
  ), per_word as materialized (
    select word, count(distinct bookmark_id) as everywhere from shared group by word
  ), library as materialized (
    select greatest(count(distinct bookmark_id), 1)::float8 as bookmarks from used
  ), sizes as materialized (
    select category_id, count(*) as size from used group by category_id
  ), per_category as materialized (
    select category_id, word, count(*) as here from shared group by category_id, word
  ), points as (
    select p.category_id,
           ln(1 + l.bookmarks / w.everywhere)
             * greatest(p.here - w.everywhere * z.size / l.bookmarks, 0)
             -- A word only one bookmark here has is mostly chance.
             * case when p.here = 1 then 0.5 else 1 end
             / (w.everywhere + 3) as points
    from per_category p join per_word w using (word) join sizes z using (category_id)
    cross join library l
    union all
    -- A whole name, or a whole part of 'Coats, jackets': 'new' alone is not
    -- 'New apartment'. Half the points when only the description has it.
    select c.id, max(case when n.words <@ page.head then 4 when n.words <@ page.words then 2 else 0 end)
    from public.categories c cross join page
    cross join lateral regexp_split_to_table(c.name, '[,&/]') part
    cross join lateral (select public.telling_words(
      tsvector_to_array(to_tsvector('pg_catalog.simple', part))) as words offset 0) n
    where c.deleted_at is null and n.words <> '{}'
    group by c.id
    union all
    select category_id, 10.0 * count(*) / (sum(count(*)) over () + 3)
    from used where same_place group by category_id
  ), scored as (
    select category_id, sum(points) as points from points group by category_id having sum(points) > 0
  ), ranked as (
    select category_id, points, max(points) over () as best,
           row_number() over (order by points desc, category_id) as rank
    from scored
  )
  select coalesce(array_agg(category_id order by rank), '{}')
  from ranked where rank <= 4
    and points >= case when rank = 1 then 1.5 else greatest(2.5, 0.5 * best) end;
$$;

-- For signed-in people only.
revoke execute on function public.category_guesses(uuid) from public, anon;
revoke execute on function public.telling_words(text[]) from public, anon;
revoke execute on function public.word_key(text) from public, anon;
revoke execute on function public.category_habits() from public, anon;
revoke execute on function public.link_place(text) from public, anon;
grant execute on function public.category_guesses(uuid) to authenticated;
grant execute on function public.telling_words(text[]) to authenticated;
grant execute on function public.word_key(text) to authenticated;
grant execute on function public.category_habits() to authenticated;
grant execute on function public.link_place(text) to authenticated;

-- The comments in that function's own migration name helpers that were taken
-- out again before it was merged.
comment on function public.category_habits() is
  'A small copy of how the owner uses their categories, per site and overall, for the phone and the Vivaldi popup to guess offline (Issue #137). Not used by the web app, which asks category_guesses().';
