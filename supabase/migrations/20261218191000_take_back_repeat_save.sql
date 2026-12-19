-- "Saved again · Undo" and the save sheet's × on the phone (spec 2.1, SAVE-4,
-- SAVE-6): a repeat save of a link already in the library can be taken back,
-- which removes its Save history entry. Only repeat saves (event 'saved' with
-- the device's own save id) can be removed, and only by their owner. Every
-- other event stays a record that nobody changes or removes.
create policy "Owners take back a repeat save" on public.activity_events
  for delete to authenticated using (
    owner_id = (select auth.uid())
    and event = 'saved'
    and client_save_id is not null
  );
