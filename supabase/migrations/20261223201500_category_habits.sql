-- What the category picker guesses from (spec 2.1, Issue #137): how the owner
-- has used their categories, per site and overall. The mixing rule itself is
-- guessCategories in packages/core/src/organize.ts.

-- The place a link is from: the subreddit for Reddit ('r/homelab'), otherwise
-- the site without 'www.' and the like. Same rules as linkPlace in
-- packages/core/src/url.ts (checked in supabase/tests/category-habits.sql).
create function public.link_place(link text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    'r/' || lower(substring(link from '(?i)^https?://(?:[a-z0-9-]+\.)*reddit\.com(?::[0-9]+)?/r/([a-z0-9_]+)')),
    regexp_replace(
      lower(substring(link from '(?i)^https?://([^/:?#]+)')), '^(www\.|m\.|old\.|new\.)', ''),
    ''
  );
$$;

-- One small JSON object, so a device can keep a copy and guess offline:
--   recent   category ids, last used first (at most 12)
--   biggest  category ids, most bookmarks first (at most 12)
--   sites    { place: its 3 most used category ids }, for the 1,000 places
--            used last
-- An imported bookmark counts as used when it was first saved, not on the day
-- of the import. Trash is left out. Runs as the caller, so Row Level Security
-- applies.
create function public.category_habits()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with used as materialized (
    select bc.category_id,
           public.link_place(b.url) as place,
           case when bc.added_by = 'import' then b.saved_at else bc.added_at end as at
    from public.bookmark_categories bc
    join public.categories c on c.id = bc.category_id and c.deleted_at is null
    join public.bookmarks b on b.id = bc.bookmark_id and b.deleted_at is null
    where bc.deleted_at is null
  ), overall as (
    select category_id, count(*) as uses, max(at) as last_at from used group by category_id
  ), per_place as (
    select place, category_id, max(at) as last_at,
           row_number() over (
             partition by place order by count(*) desc, max(at) desc, category_id) as rank
    from used where place <> '' group by place, category_id
  ), places as (
    select place, max(last_at) as last_at,
           jsonb_agg(category_id order by rank) filter (where rank <= 3) as ids
    from per_place group by place
    order by max(last_at) desc, place limit 1000
  )
  select jsonb_build_object(
    'recent', coalesce((select jsonb_agg(category_id order by last_at desc, category_id)
      from (select * from overall order by last_at desc, category_id limit 12) r), '[]'),
    'biggest', coalesce((select jsonb_agg(category_id order by uses desc, last_at desc, category_id)
      from (select * from overall order by uses desc, last_at desc, category_id limit 12) t), '[]'),
    'sites', coalesce((select jsonb_object_agg(place, ids) from places), '{}')
  );
$$;
