-- AI auto-tags (spec 4.3, Issue #26 part 5): after a bookmark's details
-- arrive, a background job adds up to 4 tags without asking. The links use
-- the tag tables as they are (added_by = 'ai', confidence); this adds the job
-- type and records which model chose each AI tag, as every AI suggestion does.

alter type public.job_type add value if not exists 'suggest_tags';

alter table public.bookmark_tags add column model text;

comment on column public.bookmark_tags.model is
  'For AI tags: the provider''s model that chose the tag. Empty for the owner''s own tags.';
