-- When each live category was last used: the newest time a bookmark was put
-- in it, or when it was made if never. For the Categories page's "Recent"
-- sort (spec 4.1). Runs as the caller, so Row Level Security applies.
create function public.category_last_used()
returns table (category_id uuid, last_used timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, greatest(c.created_at, max(bc.added_at))
  from public.categories c
  left join public.bookmark_categories bc
    on bc.category_id = c.id and bc.deleted_at is null
  where c.deleted_at is null
  group by c.id;
$$;
