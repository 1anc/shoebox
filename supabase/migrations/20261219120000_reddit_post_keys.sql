-- Issue #61: the same Reddit post comes from different apps with different
-- links (with or without its title words, redd.it/ID, a comment's link...),
-- so its duplicate key is now its post ID: 'reddit.com/comments/<id>'
-- (normalizeLink in packages/core/src/url.ts, the one URL module). This
-- gives existing Reddit bookmarks the same key.

-- The post key for a stored duplicate key, or null when it isn't a Reddit
-- post link. Same rules as redditPostId in url.ts (checked in
-- supabase/tests/reddit-keys.sql against the same examples).
create function public.reddit_post_key(normalized text)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'reddit.com/comments/' || lower(coalesce(
    substring(normalized from '(?i)^redd\.it/([a-z0-9]{3,12})$'),
    substring(normalized from '(?i)^share\.redd\.it/preview/post/([a-z0-9]{3,12})(?:[/?]|$)'),
    substring(normalized from '(?i)^(?:[a-z0-9-]+\.)?reddit\.com/(?:comments|gallery)/([a-z0-9]{3,12})(?:[/?]|$)'),
    substring(normalized from '(?i)^(?:[a-z0-9-]+\.)?reddit\.com/(?:r|u|user)/[^/?]+/comments/([a-z0-9]{3,12})(?:[/?]|$)')
  ))
$$;

-- Each live Reddit bookmark gets its post key. Where the same post was
-- already saved twice under different links, only the first save gets the
-- key; the later copies keep theirs, so nothing is merged or removed without
-- the owner (product rule 3). Bookmarks in Trash keep their key too.
-- Fresh statistics, so the check for a key that's already taken uses the
-- one-per-link index instead of scanning the library for every row.
analyze public.bookmarks;

with keyed as materialized (
  select id, owner_id, saved_at, public.reddit_post_key(normalized_url) as post_key
  from public.bookmarks
  where deleted_at is null and normalized_url <> ''
), firsts as (
  select id, owner_id, post_key
  from (
    select k.*, row_number() over (partition by owner_id, post_key order by saved_at, id) as n
    from keyed k
    where post_key is not null
  ) ranked
  where n = 1
)
update public.bookmarks b
set normalized_url = f.post_key
from firsts f
where b.id = f.id
  and b.normalized_url <> f.post_key
  and not exists (
    select 1 from public.bookmarks other
    where other.owner_id = f.owner_id
      and other.deleted_at is null
      and other.normalized_url <> ''
      and other.normalized_url = f.post_key
  );
