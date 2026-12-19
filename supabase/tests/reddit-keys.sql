-- Issue #61: reddit_post_key gives the same post key as normalizeLink in
-- packages/core/src/url.ts (same examples as packages/core/tests/url.test.ts,
-- written as stored keys: no https://, "www."/"old."/"m." removed).
do $$
declare
  link text;
begin
  foreach link in array array[
    'reddit.com/r/BuyFromEU/comments/1abc23/mistral_5_flash',
    'reddit.com/r/BuyFromEU/comments/1abc23/mistral_5_flash?share_id=x',
    'reddit.com/r/buyfromeu/comments/1abc23',
    'reddit.com/comments/1abc23',
    'np.reddit.com/r/BuyFromEU/comments/1ABC23',
    'redd.it/1abc23',
    'share.redd.it/preview/post/1abc23',
    'reddit.com/gallery/1abc23',
    'reddit.com/user/someone/comments/1abc23/a_title',
    'reddit.com/r/BuyFromEU/comments/1abc23/comment/k9x8y7z',
    'reddit.com/r/BuyFromEU/comments/1abc23/mistral_5_flash/k9x8y7z'
  ] loop
    if public.reddit_post_key(link) is distinct from 'reddit.com/comments/1abc23' then
      raise exception 'Wrong post key for %: %', link, public.reddit_post_key(link);
    end if;
  end loop;
  foreach link in array array[
    'reddit.com/r/BuyFromEU',
    'reddit.com/r/BuyFromEU/s/AbCd123',
    'i.redd.it/abc123.jpg',
    'example.com/r/x/comments/1abc23',
    'notreddit.com/comments/1abc23'
  ] loop
    if public.reddit_post_key(link) is not null then
      raise exception '% is not a Reddit post link, but got %', link, public.reddit_post_key(link);
    end if;
  end loop;
end $$;
\echo 'All Reddit key checks passed'
