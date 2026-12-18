-- Additive correction. Apply only after story isolation stages 1 and 2.
-- Do not rewrite history, and do not perform the cutover automatically.
create or replace function public.hysto_preserve_notes_on_message_delete()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare next_anchor uuid;
begin
  select m.id into next_anchor from public.messages m
    where m.story_id = old.story_id and m.user_id = old.user_id
      and m.character_id = old.character_id and m.id <> old.id
    order by m.created_at, m.id limit 1;
  -- Update source and anchor together while OLD still exists; otherwise the
  -- note guard can reject the foreign key's ON DELETE SET NULL update.
  update public.story_memory_notes
    set anchor_message_id = coalesce(next_anchor, old.id),
        source_message_id = case when source_message_id = old.id then null else source_message_id end
    where story_id = old.story_id and user_id = old.user_id
      and character_id = old.character_id and anchor_message_id = old.id;
  update public.story_memory_notes set source_message_id = null
    where story_id = old.story_id and user_id = old.user_id
      and character_id = old.character_id and source_message_id = old.id;
  -- Derived summaries could contain the deleted turn, even if the checkpoint
  -- is a later message. Never apply the invalidated summary to a new scene.
  delete from public.story_memory_checkpoints where story_id = old.story_id and user_id = old.user_id;
  delete from public.story_memories where story_id = old.story_id and user_id = old.user_id;
  return old;
end $$;
revoke all on function public.hysto_preserve_notes_on_message_delete() from public,anon,authenticated;
drop trigger if exists hysto_message_delete_integrity on public.messages;
create trigger hysto_message_delete_integrity before delete on public.messages
  for each row execute function public.hysto_preserve_notes_on_message_delete();

-- Also remove stale derived memory when the conversation already has no rows.
create or replace function public.clear_story_messages(p_story_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_story_id::text, 173));
  if not exists (select 1 from public.stories s where s.id = p_story_id
    and s.user_id = v_uid and s.archived_at is null) then return false; end if;
  if exists(select 1 from public.assistant_regeneration_claims c
    where c.story_id = p_story_id and c.user_id=v_uid and c.claimed_at >= now()-interval '5 minutes')
  or exists(select 1 from public.chat_generation_claims c
    where c.story_id = p_story_id and c.user_id=v_uid and c.claimed_at >= now()-interval '5 minutes')
  then return false; end if;
  delete from public.story_memory_notes where story_id=p_story_id and user_id=v_uid;
  delete from public.story_memories where story_id=p_story_id and user_id=v_uid;
  delete from public.story_memory_checkpoints where story_id=p_story_id and user_id=v_uid;
  delete from public.messages where story_id=p_story_id and user_id=v_uid;
  update public.stories set updated_at=now() where id=p_story_id and user_id=v_uid;
  return true;
end $$;


notify pgrst, 'reload schema';
