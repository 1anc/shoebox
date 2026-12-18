-- Reader text for a saved page (spec 6.1 Reader tab, architecture data model).
-- The text itself lives in R2 (architecture pattern 8): reader_key points at
-- the Reader document (JSON blocks) and text_key at the plain text for search.
-- The database keeps only what lists and search need.
create table public.page_content (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bookmark_id uuid not null references public.bookmarks (id) on delete cascade,
  reader_key text,
  text_key text,
  snippet text not null default '',
  word_count integer not null default 0 check (word_count >= 0),
  language text,
  -- Phase 6 (AI summary and key points); empty until then.
  summary text,
  key_points jsonb,
  extracted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One Reader text per bookmark; reading the page again replaces it.
create unique index page_content_one_per_bookmark on public.page_content (owner_id, bookmark_id);

create trigger page_content_updated_at before update on public.page_content
  for each row execute function public.set_updated_at();

alter table public.page_content enable row level security;

-- People read their own. Only the background worker writes, through the
-- owner-scoped helper (architecture pattern 10).
create policy "Owners see their page content" on public.page_content
  for select to authenticated using (owner_id = (select auth.uid()));
