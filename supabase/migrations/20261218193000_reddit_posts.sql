-- Reddit posts and the links mentioned in them (spec 3, architecture data model).
-- The comment tree is a file in R2 (architecture pattern 8): comments_key
-- points at it. The database keeps the post's details and the links, which
-- lists and search need.
create table public.reddit_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bookmark_id uuid not null references public.bookmarks (id) on delete cascade,
  reddit_id text not null,
  subreddit text,
  author text,
  title text not null default '',
  body text not null default '',
  post_type text not null default 'text'
    check (post_type in ('text', 'image', 'gallery', 'video', 'link')),
  linked_url text,
  score integer,
  comment_count integer,
  flair text,
  nsfw boolean not null default false,
  posted_at timestamptz,
  -- The comment tree file in R2: <owner>/reddit/<bookmark>/comments.json.
  comments_key text,
  comments_saved integer not null default 0 check (comments_saved >= 0),
  -- Which route captured it last: the Vivaldi extension, the phone or the server.
  captured_by text not null check (captured_by in ('extension', 'phone', 'server')),
  captured_at timestamptz not null default now(),
  next_recapture_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One Reddit post per bookmark; a new capture updates it.
create unique index reddit_posts_one_per_bookmark on public.reddit_posts (owner_id, bookmark_id);
create index reddit_posts_recapture on public.reddit_posts (next_recapture_at)
  where next_recapture_at is not null;

create trigger reddit_posts_updated_at before update on public.reddit_posts
  for each row execute function public.set_updated_at();

alter table public.reddit_posts enable row level security;

-- People read their own. Only the server writes, through the owner-scoped
-- helper (architecture pattern 10).
create policy "Owners see their Reddit posts" on public.reddit_posts
  for select to authenticated using (owner_id = (select auth.uid()));

-- "Links mentioned" (spec 3, RED-3): every link in a Reddit post or its comments.
create table public.mentioned_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bookmark_id uuid not null references public.bookmarks (id) on delete cascade,
  -- The comment it was found in; null when it was in the post itself.
  comment_reddit_id text,
  url text not null,
  normalized_url text not null,
  link_text text,
  -- Set once the link is saved as its own bookmark.
  saved_bookmark_id uuid references public.bookmarks (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Each link once per bookmark, where it was first mentioned.
create unique index mentioned_links_once on public.mentioned_links (owner_id, bookmark_id, normalized_url);

alter table public.mentioned_links enable row level security;

create policy "Owners see their mentioned links" on public.mentioned_links
  for select to authenticated using (owner_id = (select auth.uid()));
