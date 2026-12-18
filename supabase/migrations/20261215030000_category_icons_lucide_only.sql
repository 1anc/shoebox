-- Category icons are Lucide icon names only, no emoji (the owner, 2026-12-15;
-- spec 4.2). Nothing could set an emoji yet, but clear any to the default
-- folder first so the rule can't fail on existing rows.
update public.categories set icon = '' where icon !~ '^[a-z0-9-]*$';

alter table public.categories
  add constraint categories_icon_is_lucide_name check (icon ~ '^[a-z0-9-]{0,64}$');

comment on column public.categories.icon is
  'A Lucide icon name, such as croissant (spec 4.2). Empty: the default folder icon.';
