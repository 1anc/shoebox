-- What the phone's save sheet and the Vivaldi popup keep a copy of, to guess
-- categories at once and offline (spec 2.1, Issue #137). Replaces the first
-- version, which nothing used yet: it listed the last used and the biggest
-- categories, which the owner no longer wants offered. Now it holds the parts
-- of category_guesses() that a device can work out by itself, with the same
-- points (packages/core/src/organize/guesses.ts adds them up):
--   sites  { place: { category id: points } }, up to 10 by how much of the
--          place's bookmarks are in the category, for the 2,000 places used
--          last. Categories with under 1 point can never be offered for it.
--   names  { category id: [the words of its name] }, one list for each part of
--          a name such as 'Coats, jackets'; names without telling words are
--          left out
-- Trash is left out. Runs as the caller, so Row Level Security applies.
create or replace function public.category_habits()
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
  ), per_place as (
    select place, category_id, max(at) as last_at,
           10.0 * count(*) / (sum(count(*)) over (partition by place) + 3) as points
    from used where place <> '' group by place, category_id
  ), places as (
    select place, max(last_at) as last_at,
           jsonb_object_agg(category_id, round(points, 2)) filter (where points >= 1) as fits
    from per_place group by place
    order by max(last_at) desc, place limit 2000
  ), names as (
    -- 'No' is no telling word, but 'No sugar' is not about sugar.
    select c.id, jsonb_agg(to_jsonb(n.words || array(
             select lower(m[1]) from regexp_matches(part, '\m(no|not|without)\M', 'gi') m))) as parts
    from public.categories c
    cross join lateral regexp_split_to_table(c.name, '[,&/]') part
    cross join lateral (select public.telling_words(
      tsvector_to_array(to_tsvector('pg_catalog.simple', part))) as words offset 0) n
    where c.deleted_at is null and n.words <> '{}'
    group by c.id
  )
  select jsonb_build_object(
    'sites', coalesce((select jsonb_object_agg(place, fits) from places where fits is not null), '{}'),
    'names', coalesce((select jsonb_object_agg(id, parts) from names), '{}')
  );
$$;

comment on function public.category_habits() is
  'A small copy of what category_guesses() knows about sites and category names, for the phone and the Vivaldi popup to guess at once and offline (Issue #137).';
