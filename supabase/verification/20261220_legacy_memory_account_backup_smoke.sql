-- Synthetic data on canonical fresh schema, before optional cutover.
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
grant usage on schema auth to authenticated;
grant select on public.characters,public.personas,public.stories,public.messages,public.story_memories,public.story_memory_checkpoints,public.assistant_response_versions to authenticated;
grant insert on public.characters,public.personas,public.messages to authenticated;
revoke all on public.account_backup_restore_requests from authenticated;
revoke insert,update,delete on public.assistant_response_versions from authenticated;
set role authenticated;
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
set request.jwt.claim.role='authenticated';
do $$
declare uid uuid:=auth.uid(); cid uuid; sid uuid; mid uuid:=gen_random_uuid(); aid uuid:=gen_random_uuid();
  pid uuid; vid uuid; token uuid; snap jsonb; result jsonb; clone uuid; req uuid:=gen_random_uuid(); failed boolean:=false;
begin
  insert into public.characters(user_id,name,image_url) values(uid,'Backup test','private-photo') returning id into cid;
  insert into public.personas(user_id,name,is_default,photo_url) values(uid,'Original persona',true,'private-persona-photo') returning id into pid;
  if not public.append_chat_user_message(mid,cid,'hello') then raise exception 'Append failed'; end if;
  select id into sid from public.stories where character_id=cid and user_id=uid and is_legacy;
  insert into public.messages(id,user_id,character_id,story_id,role,content,reply_to_message_id,created_at) values(aid,uid,cid,sid,'assistant','original',mid,clock_timestamp()+interval '1 second');
  if not public.commit_legacy_memory_from_snapshot(sid,array[aid,mid],'{}','original summary','scene','facts') then raise exception 'Legacy checkpoint failed'; end if;
  token:=public.claim_assistant_regeneration(aid,cid);
  vid:=public.finish_assistant_regeneration(aid,token,'alternative');
  if not public.select_assistant_response_version(aid,vid) then raise exception 'Selection failed'; end if;
  if exists(select 1 from public.story_memories where story_id=sid) then raise exception 'Legacy memory not invalidated'; end if;
  if public.commit_legacy_memory_from_snapshot(sid,array[aid,mid],'{}','stale','scene','facts') then raise exception 'Stale version accepted'; end if;
  if not public.commit_legacy_memory_from_snapshot(sid,array[aid,mid],array[vid],'selected summary','scene','facts') then raise exception 'Selected checkpoint failed'; end if;
  if not exists(select 1 from public.story_memories where story_id=sid and source_version_id=vid) then raise exception 'Legacy provenance absent'; end if;
  snap:=public.export_account_text_backup();
  if jsonb_array_length(snap->'characters')<>1 or jsonb_array_length(snap->'personas')<>1 or jsonb_array_length(snap->'stories')<>1 or snap::text like '%private-photo%' or snap::text like '%private-persona-photo%' then raise exception 'Backup scope or media leak'; end if;
  result:=public.restore_account_text_backup(snap,req);
  clone:=(result->'stories'->>sid::text)::uuid;
  if clone is null or clone=sid or not exists(select 1 from public.story_memory_checkpoints c join public.assistant_response_versions v on v.id=c.source_version_id where c.story_id=clone and v.is_selected and c.summary='selected summary') then raise exception 'Restore checkpoint loss'; end if;
  if public.restore_account_text_backup(snap,req)<>result or (select count(*) from public.stories where user_id=uid)<>2 or (select count(*) from public.personas where user_id=uid and is_default)<>1 then raise exception 'Idempotency/default failure'; end if;
  begin
    perform public.restore_account_text_backup(jsonb_set(snap,'{stories,0,curated_notes}', '[{"category":"invalid","body":"not valid"}]'),gen_random_uuid());
  exception when others then failed:=true; end;
  if not failed or (select count(*) from public.characters where user_id=uid)<>2 then raise exception 'Invalid restore not atomic'; end if;
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
  if jsonb_array_length(public.export_account_text_backup()->'stories')<>0 or public.commit_legacy_memory_from_snapshot(sid,array[aid,mid],array[vid],'foreign','scene','facts') then raise exception 'Foreign data exposed'; end if;
end $$;
reset role;
-- Cutover removes legacy write authority, including this newer wrapper.
revoke execute on function public.append_chat_user_message(uuid,uuid,text) from authenticated;
set role authenticated;
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
do $$
declare sid uuid; ids uuid[]; versions uuid[];
begin
  select id into sid from public.stories where user_id=auth.uid() and is_legacy;
  select array_agg(id order by created_at desc,id desc) into ids from public.messages where story_id=sid;
  select array_agg(id order by id) into versions from public.assistant_response_versions where story_id=sid and is_selected;
  if public.commit_legacy_memory_from_snapshot(sid,ids,versions,'forbidden','scene','facts') then raise exception 'Legacy wrapper bypassed cutover'; end if;
end $$;
reset role;
