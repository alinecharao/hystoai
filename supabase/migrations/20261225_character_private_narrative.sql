-- Keep existing characters and public presets compatible. Existing owner RLS
-- protects private character rows; shared presets must never contain these fields.
alter table public.characters
  add column if not exists hidden_truth text not null default '',
  add column if not exists story_rules text not null default '';
alter table public.characters drop constraint if exists characters_private_narrative_owner;
alter table public.characters add constraint characters_private_narrative_owner
  check (user_id is not null or (hidden_truth = '' and story_rules = ''));

-- Account export already uses to_jsonb(c) and includes the new optional fields.
-- Preserve both fields on account restore; older backups default to empty.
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
    insert into public.characters(user_id,name,avatar,background,description,gender,greeting,instructions,opening_scene,personality,tagline,tags,hidden_truth,story_rules)
      values(v_uid,v_row->>'name',coalesce(v_row->>'avatar','🙂'),coalesce(v_row->>'background',''),coalesce(v_row->>'description',''),
        coalesce(v_row->>'gender',''),coalesce(v_row->>'greeting',''),coalesce(v_row->>'instructions',''),coalesce(v_row->>'opening_scene',''),
        coalesce(v_row->>'personality',''),coalesce(v_row->>'tagline',''),array(select jsonb_array_elements_text(v_row->'tags')),coalesce(v_row->>'hidden_truth',''),coalesce(v_row->>'story_rules',''))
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
