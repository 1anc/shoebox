-- AI icon suggestions (Issue #27, spec 4.2): when a category is created or
-- renamed, a background job asks AI for a fitting Lucide icon. The
-- suggestion waits in Review; the icon changes only when the owner approves.

alter type public.job_type add value if not exists 'suggest_icon';

-- One waiting icon suggestion per category: a newer one replaces it.
create unique index ai_suggestions_one_icon on public.ai_suggestions (category_id)
  where kind = 'icon' and status = 'pending';

-- Queues the job for every way a category appears or is renamed: the app,
-- the extension, the import and approved AI suggestions alike.
create function public.queue_icon_suggestion() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted_at is null and (tg_op = 'INSERT' or new.name is distinct from old.name) then
    insert into public.jobs (owner_id, type, payload)
    values (
      new.owner_id,
      'suggest_icon',
      jsonb_build_object('category_id', new.id, 'reason', lower(tg_op))
    );
  end if;
  return null;
end;
$$;

create trigger categories_icon_suggestion after insert or update of name on public.categories
  for each row execute function public.queue_icon_suggestion();
