-- Favorites (Issue #11, spec 4.5): a star on any bookmark.
-- Archive keeps using status = 'archived' and Trash keeps using deleted_at,
-- both already in the thin-slice migration.

alter table public.bookmarks add column is_favorite boolean not null default false;

comment on column public.bookmarks.is_favorite is
  'Starred by the owner (spec 4.5: Favorites). Only the owner sets it.';

-- The Favorites place lists live starred bookmarks, newest first.
create index bookmarks_favorites on public.bookmarks (owner_id, saved_at desc)
  where is_favorite and deleted_at is null;

-- The Inbox view lists its columns when it is made, so it is made again to
-- include the new one. Same rule as before: live, active bookmarks with no
-- live link to a live category (spec 2.4). Runs as the caller.
create or replace view public.inbox_bookmarks with (security_invoker = true) as
select b.*
from public.bookmarks b
where b.deleted_at is null
  and b.status = 'active'
  and not exists (
    select 1
    from public.bookmark_categories bc
    join public.categories c on c.id = bc.category_id
    where bc.bookmark_id = b.id and bc.deleted_at is null and c.deleted_at is null
  );
