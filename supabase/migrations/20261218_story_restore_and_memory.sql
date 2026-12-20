-- Additive, requires the isolation and deletion-integrity migrations.
alter table public.story_memory_checkpoints add column if not exists source_version_id uuid
  references public.assistant_response_versions(id) on delete cascade;

-- Switching a selected alternative invalidates any derived memory containing
-- that turn. The selection RPC and snapshot RPC share the same story lock.
create or replace function public.hysto_invalidate_memory_on_version_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op='INSERT' and new.is_selected) or (tg_op='UPDATE' and old.is_selected is distinct from new.is_selected) then
    delete from public.story_memory_checkpoints where story_id=new.story_id and user_id=new.user_id;
  end if;
  return new;
end $$;
revoke all on function public.hysto_invalidate_memory_on_version_change() from public,anon,authenticated;
drop trigger if exists hysto_version_memory_invalidation on public.assistant_response_versions;
create trigger hysto_version_memory_invalidation after insert or update of is_selected on public.assistant_response_versions
for each row execute function public.hysto_invalidate_memory_on_version_change();

-- Compare the exact bounded snapshot while holding the story's mutation lock.
create or replace function public.commit_story_memory_from_snapshot(
  p_story_id uuid, p_message_ids uuid[], p_version_ids uuid[],
  p_summary text, p_scene text, p_known_facts text
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_ids uuid[]; v_versions uuid[]; v_version uuid; v_character uuid;
begin
  if v_uid is null or coalesce(cardinality(p_message_ids),0) not between 1 and 36 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_story_id::text, 173));
  select character_id into v_character from public.stories where id=p_story_id and user_id=v_uid and archived_at is null;
  if v_character is null then return false; end if;
  select array_agg(id order by created_at desc,id desc) into v_ids from (
    select id,created_at from public.messages where story_id=p_story_id and user_id=v_uid
    order by created_at desc,id desc limit 36
  ) recent;
  if v_ids is distinct from p_message_ids then return false; end if;
  select coalesce(array_agg(id order by id),'{}'::uuid[]) into v_versions
    from public.assistant_response_versions where story_id=p_story_id and user_id=v_uid
      and assistant_message_id=any(v_ids) and is_selected;
  if v_versions is distinct from p_version_ids then return false; end if;
  if not exists(select 1 from public.messages where id=v_ids[1] and story_id=p_story_id and user_id=v_uid and role='assistant')
    or p_summary is null or p_scene is null or p_known_facts is null
    or greatest(length(p_summary),length(p_scene),length(p_known_facts))>2400 then return false; end if;
  select id into v_version from public.assistant_response_versions where assistant_message_id=v_ids[1] and story_id=p_story_id and user_id=v_uid and is_selected;
  insert into public.story_memory_checkpoints(story_id,user_id,character_id,summary,scene,known_facts,last_processed_message_id,source_version_id)
    values(p_story_id,v_uid,v_character,p_summary,p_scene,p_known_facts,v_ids[1],v_version)
  on conflict(story_id) do update set summary=excluded.summary,scene=excluded.scene,known_facts=excluded.known_facts,
    last_processed_message_id=excluded.last_processed_message_id,source_version_id=excluded.source_version_id,
    updated_at=now(),revision=public.story_memory_checkpoints.revision+1;
  return true;
end $$;
revoke all on function public.commit_story_memory_from_snapshot(uuid,uuid[],uuid[],text,text,text) from public,anon;
grant execute on function public.commit_story_memory_from_snapshot(uuid,uuid[],uuid[],text,text,text) to authenticated;

create or replace function public.commit_story_memory_checkpoint(
  p_story_id uuid,p_assistant_message_id uuid,
  p_summary text,p_scene text,p_known_facts text
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_char uuid; v_latest uuid;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if p_summary is null or p_scene is null or p_known_facts is null or
    length(p_summary)>2400 or length(p_scene)>2400 or length(p_known_facts)>2400
  then raise exception 'Invalid memory fields'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_story_id::text, 173));
  select s.character_id into v_char from public.stories s
    where s.id = p_story_id and s.user_id = v_uid and s.archived_at is null;
  if v_char is null then return false; end if;
  select m.id into v_latest from public.messages m where m.user_id = v_uid
    and m.story_id = p_story_id and m.role = 'assistant'
    order by m.created_at desc,m.id desc limit 1;
  if v_latest is distinct from p_assistant_message_id or exists(
    select 1 from public.messages m where m.user_id = v_uid and m.story_id = p_story_id
      and (m.created_at,m.id) > (
        select a.created_at,a.id from public.messages a where a.id = p_assistant_message_id
      )
  ) or exists(
    select 1 from public.assistant_response_versions v
    where v.assistant_message_id = p_assistant_message_id and v.story_id = p_story_id
      and v.is_selected
  ) then return false; end if;
  insert into public.story_memory_checkpoints
    (story_id,user_id,character_id,summary,scene,known_facts,last_processed_message_id)
    values (p_story_id,v_uid,v_char,p_summary,p_scene,p_known_facts,p_assistant_message_id)
  on conflict (story_id) do update set
    summary=excluded.summary,scene=excluded.scene,
    known_facts=excluded.known_facts,last_processed_message_id=excluded.last_processed_message_id,
    revision=public.story_memory_checkpoints.revision+1,updated_at=now(),source_version_id=null;
  return true;
end $$;


create table if not exists public.story_restore_requests (
  user_id uuid not null, request_id uuid not null, story_id uuid not null references public.stories(id) on delete cascade,
  payload_digest text not null, primary key(user_id,request_id)
);
alter table public.story_restore_requests enable row level security;
revoke all on public.story_restore_requests from public,anon,authenticated;

-- Import only into a NEW story. Never use identifiers in the file to mutate
-- existing rows. Everything is one transaction; malformed input rolls back.
create or replace function public.restore_story_export(
  p_character_id uuid, p_title text, p_snapshot jsonb, p_request_id uuid
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid(); v_story uuid; v_msg jsonb; v_row jsonb; v_memory jsonb;
  v_map jsonb := '{}'; v_roles jsonb := '{}'; v_selected jsonb := '{}'; v_ids jsonb := '{}';
  v_old text; v_parent text; v_new uuid; v_anchor uuid; v_time timestamptz; v_prev timestamptz;
  v_last_role text; v_version uuid; v_existing record; v_digest text; v_note_order integer := 0;
begin
  if v_uid is null or p_request_id is null then raise exception 'Not authenticated or missing request'; end if;
  if not exists(select 1 from public.characters where id=p_character_id and (user_id=v_uid or user_id is null)) then
    raise exception 'Character unavailable'; end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 100 or p_snapshot is null
    or octet_length(p_snapshot::text)>12000000
    or coalesce(p_snapshot->>'schema','') not in ('hysto-story-export-v1','hysto-story-export-v2')
    or p_snapshot->'character'->>'id' is distinct from p_character_id::text
    or jsonb_typeof(p_snapshot->'messages') is distinct from 'array'
    or jsonb_typeof(p_snapshot->'assistant_versions') is distinct from 'array'
    or jsonb_typeof(p_snapshot->'curated_notes') is distinct from 'array' then raise exception 'Invalid export'; end if;
  if jsonb_array_length(p_snapshot->'messages') not between 1 and 10000
    or jsonb_array_length(p_snapshot->'assistant_versions') > 10000
    or jsonb_array_length(p_snapshot->'curated_notes') > 24 then raise exception 'Export exceeds limits'; end if;
  -- Idempotency for a retry with the same request ID; no overwrite.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_request_id::text, 174));
  v_digest:=encode(sha256(convert_to(jsonb_build_array(p_character_id,p_title,p_snapshot)::text,'UTF8')),'hex');
  select story_id,payload_digest into v_existing from public.story_restore_requests where user_id=v_uid and request_id=p_request_id;
  if found then
    if v_existing.payload_digest=v_digest then return v_existing.story_id; end if;
    raise exception 'Request already used';
  end if;
  v_story := gen_random_uuid();
  insert into public.stories(id,user_id,character_id,title,is_legacy)
    values(v_story,v_uid,p_character_id,btrim(p_title),false);

  for v_msg in select value from jsonb_array_elements(p_snapshot->'messages') loop
    v_old := v_msg->>'id'; v_parent := v_msg->>'reply_to_message_id';
    if v_old is null or v_old !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or v_map ? v_old or coalesce(v_msg->>'role','') not in ('user','assistant')
      or jsonb_typeof(v_msg->'content') is distinct from 'string'
      or length(v_msg->>'content') > 100000 or nullif(v_msg->>'created_at','') is null
      or (v_parent is not null and (v_msg->>'role'<>'assistant' or v_roles->>v_parent is distinct from 'user'))
      then raise exception 'Invalid message or reply link'; end if;
    v_time := (v_msg->>'created_at')::timestamptz;
    if not isfinite(v_time) or (v_prev is not null and v_time < v_prev - interval '1 second') then raise exception 'Invalid message order'; end if;
    -- Preserve chronological order for equal timestamps despite remapped IDs.
    if v_prev is not null and v_time<=v_prev then v_time:=v_prev+interval '1 microsecond'; end if;
    v_prev:=v_time; v_new:=gen_random_uuid();
    insert into public.messages(id,user_id,character_id,story_id,role,content,created_at,reply_to_message_id,client_message_id)
      values(v_new,v_uid,p_character_id,v_story,v_msg->>'role',v_msg->>'content',v_time,
        (v_map->>v_parent)::uuid,case when v_msg->>'client_message_id' is not null then v_new::text else null end);
    if v_anchor is null then v_anchor:=v_new; end if;
    v_map:=v_map||jsonb_build_object(v_old,v_new);
    v_roles:=v_roles||jsonb_build_object(v_old,v_msg->>'role');
    v_last_role:=v_msg->>'role';
  end loop;
  for v_row in select value from jsonb_array_elements(p_snapshot->'assistant_versions') loop
    v_old:=v_row->>'id'; v_parent:=v_row->>'assistant_message_id';
    if v_old is null or v_old !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or v_ids ? v_old
      or v_roles->>v_parent is distinct from 'assistant'
      or jsonb_typeof(v_row->'content') is distinct from 'string' or length(v_row->>'content')>100000
      or jsonb_typeof(v_row->'is_selected') is distinct from 'boolean'
      or nullif(v_row->>'created_at','') is null or not isfinite((v_row->>'created_at')::timestamptz)
      then raise exception 'Invalid alternative'; end if;
    if (v_row->>'is_selected')::boolean then
      if v_selected ? v_parent then raise exception 'Multiple selected alternatives'; end if;
      v_selected:=v_selected||jsonb_build_object(v_parent,v_old);
    end if;
    insert into public.assistant_response_versions(assistant_message_id,user_id,character_id,story_id,content,is_selected,created_at)
      values((v_map->>v_parent)::uuid,v_uid,p_character_id,v_story,v_row->>'content',(v_row->>'is_selected')::boolean,(v_row->>'created_at')::timestamptz) returning id into v_version;
    v_ids:=v_ids||jsonb_build_object(v_old,v_version);
  end loop;
  for v_row in select value from jsonb_array_elements(p_snapshot->'curated_notes') loop
    v_parent:=v_row->>'source_message_id';
    if coalesce(v_row->>'category','') not in ('fact','timeline','knowledge','private')
      or jsonb_typeof(v_row->'body') is distinct from 'string'
      or length(btrim(v_row->>'body')) not between 1 and 280
      or (v_parent is not null and not (v_map ? v_parent)) then raise exception 'Invalid note'; end if;
    v_note_order:=v_note_order+1;
    insert into public.story_memory_notes(user_id,character_id,story_id,anchor_message_id,source_message_id,category,body,created_at)
      values(v_uid,p_character_id,v_story,v_anchor,(v_map->>v_parent)::uuid,v_row->>'category',v_row->>'body',now()+v_note_order*interval '1 microsecond');
  end loop;
  v_memory:=p_snapshot->'memory_checkpoint';
  if v_memory is not null and v_memory<>'null'::jsonb then
    v_parent:=v_memory->>'last_processed_message_id';
    if v_roles->>v_parent is distinct from 'assistant' or (v_selected->>v_parent) is distinct from (v_memory->>'source_version_id')
      or jsonb_typeof(v_memory->'summary') is distinct from 'string'
      or jsonb_typeof(v_memory->'scene') is distinct from 'string'
      or jsonb_typeof(v_memory->'known_facts') is distinct from 'string'
      or greatest(length(v_memory->>'summary'),length(v_memory->>'scene'),length(v_memory->>'known_facts'))>2400
      then raise exception 'Invalid memory checkpoint'; end if;
    insert into public.story_memory_checkpoints(story_id,user_id,character_id,summary,scene,known_facts,last_processed_message_id,source_version_id)
      values(v_story,v_uid,p_character_id,v_memory->>'summary',
        case when (v_map->>v_parent)::uuid=v_new and v_last_role='assistant' then v_memory->>'scene' else '' end,
        v_memory->>'known_facts',(v_map->>v_parent)::uuid,(v_ids->>(v_memory->>'source_version_id'))::uuid);
  end if;
  insert into public.story_restore_requests(user_id,request_id,story_id,payload_digest) values(v_uid,p_request_id,v_story,v_digest);
  return v_story;
end $$;
revoke all on function public.restore_story_export(uuid,text,jsonb,uuid) from public,anon;
grant execute on function public.restore_story_export(uuid,text,jsonb,uuid) to authenticated;
notify pgrst, 'reload schema';
