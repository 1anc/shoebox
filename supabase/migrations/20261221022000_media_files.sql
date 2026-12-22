-- Pictures and files kept with a bookmark (spec 3: "Images: downloaded and
-- stored in our own file storage, so a deleted post still shows them";
-- architecture data model). The file itself is in R2 under storage_key; the
-- database keeps what lists and the Reader need. First use: a Reddit post's
-- images, sent by the Vivaldi extension (later the phone too).
create table public.media_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bookmark_id uuid not null references public.bookmarks (id) on delete cascade,
  kind text not null check (kind in ('reddit-image')),
  -- <owner>/reddit/<bookmark>/image-<n>.<ext>
  storage_key text not null,
  -- Where it came from, and its place in the post (1 = first picture).
  original_url text not null,
  position integer not null check (position >= 1),
  mime_type text not null,
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  size integer not null check (size >= 0),
  created_at timestamptz not null default now()
);

-- Each picture once per bookmark, however often the post is captured.
create unique index media_files_once on public.media_files (owner_id, bookmark_id, original_url);
create index media_files_bookmark on public.media_files (bookmark_id, position);

alter table public.media_files enable row level security;

-- People read their own. Only the server writes, through the owner-scoped
-- helper (architecture pattern 10), because the file goes to R2 first.
create policy "Owners see their media files" on public.media_files
  for select to authenticated using (owner_id = (select auth.uid()));
