create or replace function public.hysto_assistant_insert_allowed(
  p_user_id uuid,
  p_character_id uuid,
  p_story_id uuid,
  p_reply_to_message_id uuid
) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_user_id = auth.uid()
    and exists (
      select 1
      from public.chat_generation_claims c
      join public.messages parent on parent.id = c.user_message_id
      where c.user_message_id = p_reply_to_message_id
        and c.user_id = p_user_id
        and c.character_id = p_character_id
        and c.story_id = p_story_id
        and c.claimed_at >= now() - interval '5 minutes'
        and parent.user_id = p_user_id
        and parent.character_id = p_character_id
        and parent.story_id = p_story_id
        and parent.role = 'user'
        and parent.reply_to_message_id is null
    );
$$;

revoke all on function public.hysto_assistant_insert_allowed(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.hysto_assistant_insert_allowed(uuid,uuid,uuid,uuid) to authenticated;

drop policy if exists "insert own msgs" on public.messages;
create policy "insert own msgs" on public.messages
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and (
    (role = 'user' and reply_to_message_id is null)
    or (
      role = 'assistant'
      and public.hysto_assistant_insert_allowed(
        user_id, character_id, story_id, reply_to_message_id
      )
    )
  )
);

create or replace function public.claim_assistant_regeneration(
  p_assistant_message_id uuid,
  p_character_id uuid
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_token uuid; v_latest uuid;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_character_id::text, 173));
  select m.id into v_latest from public.messages m
    where m.user_id = v_uid and m.character_id = p_character_id
    order by m.created_at desc, m.id desc limit 1;
  if v_latest is distinct from p_assistant_message_id or not exists (
    select 1 from public.messages m
    join public.messages parent on parent.id = m.reply_to_message_id
    where m.id = p_assistant_message_id
      and m.user_id = v_uid and m.character_id = p_character_id
      and m.role = 'assistant'
      and parent.user_id = v_uid and parent.character_id = p_character_id
      and parent.story_id = m.story_id
      and parent.role = 'user' and parent.reply_to_message_id is null
  ) then
    return null;
  end if;
  insert into public.assistant_regeneration_claims
    (assistant_message_id, user_id, character_id)
  values (p_assistant_message_id, v_uid, p_character_id)
  on conflict (assistant_message_id) do update set
    claim_token = gen_random_uuid(), claimed_at = now()
    where public.assistant_regeneration_claims.claimed_at < now() - interval '5 minutes'
  returning claim_token into v_token;
  return v_token;
end;
$$;

create or replace function public.claim_story_regeneration(
  p_assistant_message_id uuid,
  p_story_id uuid
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_char uuid; v_latest uuid; v_token uuid;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_story_id::text, 173));
  select s.character_id into v_char from public.stories s
    where s.id = p_story_id and s.user_id = v_uid and s.archived_at is null;
  if v_char is null then return null; end if;
  select m.id into v_latest from public.messages m where m.user_id = v_uid
    and m.story_id = p_story_id order by m.created_at desc,m.id desc limit 1;
  if v_latest is distinct from p_assistant_message_id or not exists (
    select 1 from public.messages m
    join public.messages parent on parent.id = m.reply_to_message_id
    where m.id = p_assistant_message_id
      and m.user_id = v_uid and m.story_id = p_story_id
      and m.character_id = v_char and m.role = 'assistant'
      and parent.user_id = v_uid and parent.story_id = p_story_id
      and parent.character_id = v_char
      and parent.role = 'user' and parent.reply_to_message_id is null
  ) then return null; end if;
  insert into public.assistant_regeneration_claims
    (assistant_message_id,user_id,character_id,story_id)
  values (p_assistant_message_id,v_uid,v_char,p_story_id)
  on conflict (assistant_message_id) do update
    set claim_token = gen_random_uuid(), claimed_at = now()
    where public.assistant_regeneration_claims.claimed_at < now() - interval '5 minutes'
  returning claim_token into v_token;
  return v_token;
end $$;

create or replace function public.finish_assistant_regeneration(
  p_assistant_message_id uuid,
  p_claim_token uuid,
  p_content text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_character uuid; v_latest uuid; v_version uuid;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if p_content is null or length(btrim(p_content)) = 0 then raise exception 'Empty response'; end if;
  select c.character_id into v_character from public.assistant_regeneration_claims c
    where c.assistant_message_id = p_assistant_message_id
      and c.user_id = v_uid and c.claim_token = p_claim_token
      and c.claimed_at >= now() - interval '5 minutes';
  if v_character is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_character::text, 173));
  select m.id into v_latest from public.messages m where m.user_id = v_uid
    and m.character_id = v_character order by m.created_at desc, m.id desc limit 1;
  if v_latest is distinct from p_assistant_message_id or not exists (
    select 1 from public.messages m
    join public.messages parent on parent.id = m.reply_to_message_id
    where m.id = p_assistant_message_id
      and m.user_id = v_uid and m.character_id = v_character
      and m.role = 'assistant'
      and parent.user_id = v_uid and parent.character_id = v_character
      and parent.story_id = m.story_id
      and parent.role = 'user' and parent.reply_to_message_id is null
  ) then return null; end if;
  update public.assistant_response_versions set is_selected = false
    where assistant_message_id = p_assistant_message_id and user_id = v_uid and is_selected;
  insert into public.assistant_response_versions
    (assistant_message_id, user_id, character_id, content, is_selected)
  values (p_assistant_message_id, v_uid, v_character, p_content, true)
  returning id into v_version;
  delete from public.assistant_regeneration_claims where assistant_message_id = p_assistant_message_id
    and user_id = v_uid and claim_token = p_claim_token;
  return v_version;
end;
$$;

create or replace function public.finish_story_regeneration(
  p_assistant_message_id uuid,
  p_claim_token uuid,
  p_content text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_char uuid; v_story uuid; v_latest uuid; v_version uuid;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if p_content is null or length(btrim(p_content)) = 0 then raise exception 'Empty response'; end if;
  select c.story_id,c.character_id into v_story,v_char
    from public.assistant_regeneration_claims c
    where c.assistant_message_id = p_assistant_message_id
      and c.user_id = v_uid and c.claim_token = p_claim_token
      and c.claimed_at >= now() - interval '5 minutes';
  if v_story is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_story::text, 173));
  if not exists (
    select 1 from public.assistant_regeneration_claims c
    where c.assistant_message_id=p_assistant_message_id
      and c.user_id=v_uid and c.story_id=v_story
      and c.claim_token=p_claim_token
      and c.claimed_at >= now()-interval '5 minutes'
  ) then return null; end if;
  select m.id into v_latest from public.messages m where m.user_id = v_uid
    and m.story_id = v_story order by m.created_at desc,m.id desc limit 1;
  if v_latest is distinct from p_assistant_message_id or not exists (
    select 1 from public.messages m
    join public.messages parent on parent.id = m.reply_to_message_id
    where m.id = p_assistant_message_id
      and m.user_id = v_uid and m.story_id = v_story
      and m.character_id = v_char and m.role = 'assistant'
      and parent.user_id = v_uid and parent.story_id = v_story
      and parent.character_id = v_char
      and parent.role = 'user' and parent.reply_to_message_id is null
  ) then return null; end if;
  update public.assistant_response_versions set is_selected = false
    where assistant_message_id = p_assistant_message_id and user_id = v_uid
      and story_id = v_story and is_selected;
  insert into public.assistant_response_versions
    (assistant_message_id,user_id,character_id,story_id,content,is_selected)
  values (p_assistant_message_id,v_uid,v_char,v_story,p_content,true)
  returning id into v_version;
  delete from public.assistant_regeneration_claims
    where assistant_message_id = p_assistant_message_id and user_id = v_uid
      and story_id = v_story and claim_token = p_claim_token;
  return v_version;
end $$;

revoke all on function public.claim_assistant_regeneration(uuid,uuid) from public,anon;
revoke all on function public.finish_assistant_regeneration(uuid,uuid,text) from public,anon;
revoke all on function public.claim_story_regeneration(uuid,uuid) from public,anon;
revoke all on function public.finish_story_regeneration(uuid,uuid,text) from public,anon;
grant execute on function public.claim_assistant_regeneration(uuid,uuid) to authenticated;
grant execute on function public.finish_assistant_regeneration(uuid,uuid,text) to authenticated;
grant execute on function public.claim_story_regeneration(uuid,uuid) to authenticated;
grant execute on function public.finish_story_regeneration(uuid,uuid,text) to authenticated;

notify pgrst, 'reload schema';