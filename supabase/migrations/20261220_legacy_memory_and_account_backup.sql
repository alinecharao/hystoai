-- Additive fixes, after isolation and version-aware memory. No production cutover.
alter table public.story_memories add column if not exists source_version_id uuid
  references public.assistant_response_versions(id) on delete cascade;

-- Legacy and independent mutations share character/story locks respectively.
-- The legacy endpoint cannot be used after cutover revokes legacy RPCs.
create or replace function public.commit_legacy_memory_from_snapshot(
  p_story_id uuid, p_message_ids uuid[], p_version_ids uuid[],
  p_summary text, p_scene text, p_known_facts text
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_character uuid; v_origin uuid; v_legacy_rpc regprocedure;
begin
  v_legacy_rpc:=to_regprocedure('public.append_chat_user_message(uuid,uuid,text)');
  if v_uid is null or v_legacy_rpc is null or not has_function_privilege('authenticated',v_legacy_rpc,'EXECUTE') then return false; end if;
  select character_id into v_character from public.stories
    where id=p_story_id and user_id=v_uid and is_legacy and archived_at is null;
  if v_character is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_character::text, 173));
  if (select count(*) from public.stories where user_id=v_uid and character_id=v_character)<>1 then return false; end if;
  -- Also checks exact latest message IDs and selected alternative IDs atomically.
  if not public.commit_story_memory_from_snapshot(p_story_id,p_message_ids,p_version_ids,p_summary,p_scene,p_known_facts) then return false; end if;
  select source_version_id into v_origin from public.story_memory_checkpoints where story_id=p_story_id and user_id=v_uid;
  insert into public.story_memories(user_id,character_id,story_id,summary,scene,known_facts,last_processed_message_id,source_ids,source_version_id)
    values(v_uid,v_character,p_story_id,p_summary,p_scene,p_known_facts,p_message_ids[1],p_message_ids,v_origin)
  on conflict(user_id,character_id) do update set summary=excluded.summary,scene=excluded.scene,
    known_facts=excluded.known_facts,last_processed_message_id=excluded.last_processed_message_id,
    source_ids=excluded.source_ids,source_version_id=excluded.source_version_id,
    revision=public.story_memories.revision+1,updated_at=now();
  return true;
end $$;
revoke all on function public.commit_legacy_memory_from_snapshot(uuid,uuid[],uuid[],text,text,text) from public,anon;
grant execute on function public.commit_legacy_memory_from_snapshot(uuid,uuid[],uuid[],text,text,text) to authenticated;

-- Invalidate derived legacy summary when a version changes; preserve the
-- narrative rows and manually curated notes.
create or replace function public.hysto_invalidate_memory_on_version_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (tg_op='INSERT' and new.is_selected) or (tg_op='UPDATE' and old.is_selected is distinct from new.is_selected) then
    delete from public.story_memory_checkpoints where story_id=new.story_id and user_id=new.user_id;
    delete from public.story_memories where story_id=new.story_id and user_id=new.user_id;
  end if;
  return new;
end $$;
-- Legacy automatic checkpoints always summarize the original response.
-- Reset source provenance on the old RPC path, without overwriting the
-- backup metadata of messages or replacing the legacy primary key.
do $migration$ begin
  if to_regprocedure('public.commit_chat_story_memory(uuid,uuid,text,text,text)') is not null then
    execute $ddl$
create or replace function public.commit_chat_story_memory(
  p_character_id uuid,
  p_assistant_message_id uuid,
  p_summary text,
  p_scene text,
  p_known_facts text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_latest_id uuid;
  v_latest_role text;
  v_story uuid;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if p_summary is null or p_scene is null or p_known_facts is null
    or length(p_summary) > 2400 or length(p_scene) > 2400 or length(p_known_facts) > 2400 then
    raise exception 'Invalid story memory fields';
  end if;

  -- Serialize memory commits with user-message appends and reply selections.
  -- The actual row order is checked after obtaining this transaction lock.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_character_id::text, 173));
  select id into v_story from public.stories where user_id=v_uid and character_id=p_character_id and is_legacy and archived_at is null;
  if v_story is null or (select count(*) from public.stories where user_id=v_uid and character_id=p_character_id)<>1 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_story::text, 173));
  select m.id, m.role into v_latest_id, v_latest_role
    from public.messages m
    where m.user_id = v_uid and m.character_id = p_character_id and m.story_id=v_story
    order by m.created_at desc, m.id desc
    limit 1;
  if v_latest_id is distinct from p_assistant_message_id or v_latest_role is distinct from 'assistant' then
    return false;
  end if;

  -- Background memory of the immutable original response cannot overwrite
  -- continuity after an alternative response has been selected.
  if exists (
    select 1 from public.assistant_response_versions v
    where v.assistant_message_id = p_assistant_message_id and v.user_id = v_uid
      and v.character_id = p_character_id and v.is_selected
  ) then return false; end if;

  insert into public.story_memories
    (user_id, character_id, summary, scene, known_facts,
     last_processed_message_id, updated_at)
  values
    (v_uid, p_character_id, p_summary, p_scene, p_known_facts,
     p_assistant_message_id, now())
  on conflict (user_id, character_id) do update set
    summary = excluded.summary,
    scene = excluded.scene,
    known_facts = excluded.known_facts,
    last_processed_message_id = excluded.last_processed_message_id,
    updated_at = excluded.updated_at, source_version_id=null;
  return true;
end;
$$;
$ddl$;
  end if;
end $migration$;

-- Account snapshot is one SQL statement (consistent MVCC read) and excludes
-- credentials, live sessions, leases, media URLs and private storage objects.
create or replace function public.export_account_text_backup()
returns jsonb language sql stable security definer set search_path = ''
as $$
select case when auth.uid() is null then null else jsonb_build_object(
  'schema','hysto-account-text-v1','exported_at',now(),
  'characters',coalesce((
    select jsonb_agg((to_jsonb(c)-'user_id'-'image_url') order by c.created_at,c.id)
    from public.characters c where c.user_id=auth.uid() or
      (c.user_id is null and exists(select 1 from public.stories s where s.character_id=c.id and s.user_id=auth.uid()))
  ),'[]'::jsonb),
  'personas',coalesce((
    select jsonb_agg((to_jsonb(p)-'user_id'-'photo_url') order by p.created_at,p.id) from public.personas p where p.user_id=auth.uid()
  ),'[]'::jsonb),
  'stories',coalesce((
    select jsonb_agg(jsonb_build_object(
      'schema','hysto-story-export-v2','exported_at',now(),
      'character',jsonb_build_object('id',c.id,'name',c.name),
      'story',jsonb_build_object('id',s.id,'title',s.title,'is_legacy',s.is_legacy,'archived_at',s.archived_at),
      'messages',coalesce((select jsonb_agg(to_jsonb(m)-'user_id'-'character_id'-'story_id' order by m.created_at,m.id)
        from public.messages m where m.story_id=s.id and m.user_id=auth.uid()),'[]'::jsonb),
      'assistant_versions',coalesce((select jsonb_agg(to_jsonb(v)-'user_id'-'character_id'-'story_id' order by v.created_at,v.id)
        from public.assistant_response_versions v where v.story_id=s.id and v.user_id=auth.uid()),'[]'::jsonb),
      'curated_notes',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'category',n.category,'body',n.body,'source_message_id',n.source_message_id) order by n.created_at,n.id)
        from public.story_memory_notes n where n.story_id=s.id and n.user_id=auth.uid()
          and n.anchor_message_id=(select id from public.messages m where m.story_id=s.id and m.user_id=auth.uid() order by created_at,id limit 1)),'[]'::jsonb),
      'memory_checkpoint',(
        select jsonb_build_object('summary',q.summary,'scene',case when q.last_processed_message_id=(select id from public.messages where story_id=s.id and user_id=auth.uid() order by created_at desc,id desc limit 1) then q.scene else '' end,
          'known_facts',q.known_facts,'last_processed_message_id',q.last_processed_message_id,'source_version_id',q.source_version_id,'updated_at',q.updated_at)
        from (
          select summary,scene,known_facts,last_processed_message_id,source_version_id,updated_at from public.story_memory_checkpoints where story_id=s.id and user_id=auth.uid()
          union all
          select summary,scene,known_facts,last_processed_message_id,source_version_id,updated_at from public.story_memories where story_id=s.id and user_id=auth.uid() and s.is_legacy
        ) q
        where exists(select 1 from public.messages m where m.id=q.last_processed_message_id and m.story_id=s.id and m.user_id=auth.uid() and m.role='assistant')
          and q.source_version_id is not distinct from (select v.id from public.assistant_response_versions v where v.assistant_message_id=q.last_processed_message_id and v.story_id=s.id and v.user_id=auth.uid() and v.is_selected)
        order by q.updated_at desc limit 1
      )
    ) order by s.created_at,s.id)
    from public.stories s join public.characters c on c.id=s.character_id
    where s.user_id=auth.uid() and (c.user_id=auth.uid() or c.user_id is null)
  ),'[]'::jsonb)
) end;
$$;
revoke all on function public.export_account_text_backup() from public,anon;
grant execute on function public.export_account_text_backup() to authenticated;

create table if not exists public.account_backup_restore_requests(
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null, payload_digest text not null, result jsonb not null,
  primary key(user_id,request_id)
);
alter table public.account_backup_restore_requests enable row level security;
revoke all on public.account_backup_restore_requests from public,anon,authenticated;

-- Restores only copies, even when the source IDs already exist. Returns maps
-- for local preferences/drafts; no source owner IDs or session data are trusted.
create or replace function public.restore_account_text_backup(p_backup jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid:=auth.uid(); v_digest text; v_existing record;
  v_row jsonb; v_old text; v_id uuid; v_char uuid; v_story uuid;
  v_chars jsonb:='{}'; v_personas jsonb:='{}'; v_stories jsonb:='{}'; v_result jsonb;
  v_title text; v_default boolean; v_is_default boolean; v_data jsonb;
begin
  if v_uid is null or p_request_id is null or p_backup is null or octet_length(p_backup::text)>12000000
    or p_backup->>'schema' is distinct from 'hysto-account-text-v1'
    or jsonb_typeof(p_backup->'characters') is distinct from 'array'
    or jsonb_typeof(p_backup->'personas') is distinct from 'array'
    or jsonb_typeof(p_backup->'stories') is distinct from 'array'
    then raise exception 'Invalid account backup'; end if;
  if jsonb_array_length(p_backup->'characters')>500 or jsonb_array_length(p_backup->'personas')>500
    or jsonb_array_length(p_backup->'stories')>500 then raise exception 'Backup exceeds limits'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':account-restore',175));
  v_digest:=encode(sha256(convert_to(p_backup::text,'UTF8')),'hex');
  select result,payload_digest into v_existing from public.account_backup_restore_requests where user_id=v_uid and request_id=p_request_id;
  if found then
    if v_existing.payload_digest=v_digest then return v_existing.result; end if;
    raise exception 'Request already used';
  end if;
  for v_row in select value from jsonb_array_elements(p_backup->'characters') loop
    v_old:=v_row->>'id';
    if v_old is null or v_old !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or v_chars ? v_old
      or length(btrim(coalesce(v_row->>'name',''))) not between 1 and 200
      or jsonb_typeof(v_row->'tags') is distinct from 'array' then raise exception 'Invalid character'; end if;
    insert into public.characters(user_id,name,avatar,background,description,gender,greeting,instructions,opening_scene,personality,tagline,tags)
      values(v_uid,v_row->>'name',coalesce(v_row->>'avatar','🙂'),coalesce(v_row->>'background',''),coalesce(v_row->>'description',''),
        coalesce(v_row->>'gender',''),coalesce(v_row->>'greeting',''),coalesce(v_row->>'instructions',''),coalesce(v_row->>'opening_scene',''),
        coalesce(v_row->>'personality',''),coalesce(v_row->>'tagline',''),array(select jsonb_array_elements_text(v_row->'tags')))
      returning id into v_id;
    v_chars:=v_chars||jsonb_build_object(v_old,v_id);
  end loop;
  select exists(select 1 from public.personas where user_id=v_uid and is_default) into v_default;
  for v_row in select value from jsonb_array_elements(p_backup->'personas') loop
    v_old:=v_row->>'id';
    if v_old is null or v_old !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or v_personas ? v_old
      or length(btrim(coalesce(v_row->>'name',''))) not between 1 and 80
      or jsonb_typeof(v_row->'is_default') is distinct from 'boolean' then raise exception 'Invalid persona'; end if;
    v_is_default:=not v_default and (v_row->>'is_default')::boolean;
    insert into public.personas(user_id,name,age,boundaries,description,dislikes,gender,likes,role_description,is_default)
      values(v_uid,v_row->>'name',(v_row->>'age')::integer,coalesce(v_row->>'boundaries',''),coalesce(v_row->>'description',''),
        coalesce(v_row->>'dislikes',''),coalesce(v_row->>'gender',''),coalesce(v_row->>'likes',''),coalesce(v_row->>'role_description',''),v_is_default)
      returning id into v_id;
    v_default:=v_default or v_is_default;
    v_personas:=v_personas||jsonb_build_object(v_old,v_id);
  end loop;
  for v_row in select value from jsonb_array_elements(p_backup->'stories') loop
    v_old:=v_row->'story'->>'id'; v_char:=(v_chars->>(v_row->'character'->>'id'))::uuid;
    v_title:=v_row->'story'->>'title';
    if v_old is null or v_old !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or v_stories ? v_old or v_char is null
      or length(btrim(coalesce(v_title,''))) not between 1 and 100
      or v_row->>'schema' is distinct from 'hysto-story-export-v2'
      or jsonb_typeof(v_row->'messages') is distinct from 'array'
      or jsonb_typeof(v_row->'assistant_versions') is distinct from 'array'
      or jsonb_typeof(v_row->'curated_notes') is distinct from 'array' then raise exception 'Invalid story'; end if;
    if jsonb_array_length(v_row->'messages')=0 then
      if jsonb_array_length(v_row->'assistant_versions')<>0 or jsonb_array_length(v_row->'curated_notes')<>0
        or coalesce(v_row->'memory_checkpoint','null'::jsonb)<>'null'::jsonb then raise exception 'Invalid empty story'; end if;
      insert into public.stories(user_id,character_id,title,is_legacy) values(v_uid,v_char,v_title,false) returning id into v_story;
    else
      v_data:=jsonb_set(v_row,'{character,id}',to_jsonb(v_char));
      v_story:=public.restore_story_export(v_char,v_title,v_data,gen_random_uuid());
    end if;
    if v_row->'story'->>'archived_at' is not null then
      update public.stories set archived_at=(v_row->'story'->>'archived_at')::timestamptz where id=v_story and user_id=v_uid;
    end if;
    v_stories:=v_stories||jsonb_build_object(v_old,v_story);
  end loop;
  v_result:=jsonb_build_object('characters',v_chars,'personas',v_personas,'stories',v_stories);
  insert into public.account_backup_restore_requests(user_id,request_id,payload_digest,result) values(v_uid,p_request_id,v_digest,v_result);
  return v_result;
end $$;
revoke all on function public.restore_account_text_backup(jsonb,uuid) from public,anon;
grant execute on function public.restore_account_text_backup(jsonb,uuid) to authenticated;
notify pgrst, 'reload schema';
