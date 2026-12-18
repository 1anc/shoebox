-- Why a search result matched (spec 5.1): for each result whose title
-- doesn't hold the search words, the field that does (the owner's note, the
-- description, or the link) and a short snippet of it with the matched
-- words marked. The marks are the private-use characters U+E000 (start) and
-- U+E001 (end), which never occur in saved text; the app turns them into
-- highlights. Runs as the caller, so Row Level Security applies.
create function public.search_snippets(ids uuid[], query text)
returns table (id uuid, field text, snippet text)
language sql
stable
security invoker
set search_path = ''
as $$
  with words as (
    select quote_literal(word) || ':*' as term
    from regexp_split_to_table(lower(trim(query)), '[^[:alnum:]]+') as word
    where word <> ''
  ),
  q as (
    -- All words (as search_bookmarks uses), and any word (for one field).
    select to_tsquery('simple', string_agg(term, ' & ')) as all_words,
      to_tsquery('simple', string_agg(term, ' | ')) as any_word
    from words
  )
  select b.id, m.field,
    ts_headline('simple', m.body, q.any_word,
      'StartSel=' || chr(57344) || ', StopSel=' || chr(57345)
        || ', MaxWords=22, MinWords=10, ShortWord=2, MaxFragments=1, FragmentDelimiter=" … "')
  from public.bookmarks b
  cross join q
  cross join lateral (
    select f.field, f.body
    from (values (1, 'note', b.note), (2, 'description', b.description), (3, 'link', b.url))
      as f(ord, field, body)
    where f.body <> '' and to_tsvector('simple', f.body) @@ q.any_word
    order by f.ord
    limit 1
  ) m
  where q.all_words is not null
    and b.id = any(ids)
    and not (to_tsvector('simple', b.title) @@ q.all_words);
$$;
