-- Synthetic data, after the stage 3 and deletion smoke tests. No real accounts.
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
set request.jwt.claim.role='authenticated';
do $$
declare snapshot jsonb := '{
  "schema":"hysto-story-export-v2","character":{"id":"33333333-3333-4333-8333-333333333333"},
  "messages":[
    {"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"user","content":"pergunta","created_at":"2026-01-01T00:00:00Z","client_message_id":"old"},
    {"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","role":"assistant","content":"original","created_at":"2026-01-01T00:00:00Z","reply_to_message_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"}],
  "assistant_versions":[{"id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1","assistant_message_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","content":"alternativa","created_at":"2026-01-01T00:01:00Z","is_selected":false}],
  "curated_notes":[{"id":"cccccccc-cccc-4ccc-8ccc-ccccccccccc1","category":"fact","body":"nota","source_message_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"}],
  "memory_checkpoint":{"summary":"resumo","scene":"cena","known_facts":"fatos","last_processed_message_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"}
}'::jsonb;
  sid uuid; sid2 uuid; ids uuid[]; before_count int; failed boolean := false; vid uuid;
begin
  select count(*) into before_count from public.stories;
  sid:=public.restore_story_export('33333333-3333-4333-8333-333333333333','Restored',snapshot,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa19');
  sid2:=public.restore_story_export('33333333-3333-4333-8333-333333333333','Restored',snapshot,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa19');
  if sid<>sid2 or (select count(*) from public.stories)<>before_count+1 then raise exception 'Not idempotent'; end if;
  select array_agg(id order by created_at desc,id desc) into ids from public.messages where story_id=sid;
  if cardinality(ids)<>2 or ids[1]='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2' or
    not exists(select 1 from public.messages where story_id=sid and id=ids[1] and reply_to_message_id=ids[2] and role='assistant')
    or not exists(select 1 from public.story_memory_notes where story_id=sid and anchor_message_id=ids[2] and source_message_id=ids[2] and body='nota')
    or not exists(select 1 from public.story_memory_checkpoints where story_id=sid and last_processed_message_id=ids[1] and summary='resumo')
    or not exists(select 1 from public.assistant_response_versions where story_id=sid and assistant_message_id=ids[1] and content='alternativa')
    then raise exception 'Restore data/link loss'; end if;
  begin
    perform public.restore_story_export('33333333-3333-4333-8333-333333333333','Bad',jsonb_set(snapshot,'{curated_notes,0,source_message_id}','"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa18"'),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa18');
  exception when others then failed:=true; end;
  if not failed or (select count(*) from public.stories)<>before_count+1 then raise exception 'Bad import not rolled back'; end if;
  if public.commit_story_memory_from_snapshot(sid,array[ids[1]],'{}','stale','scene','facts') then raise exception 'Stale snapshot accepted'; end if;
  if not public.commit_story_memory_from_snapshot(sid,ids,'{}','new summary','scene','facts') then raise exception 'Valid snapshot rejected'; end if;
  select id into vid from public.assistant_response_versions where story_id=sid;
  if not public.select_story_response_version(sid,ids[1],vid) then raise exception 'Could not select version'; end if;
  if public.commit_story_memory_from_snapshot(sid,ids,'{}','stale version','scene','facts') then raise exception 'Stale selection accepted'; end if;
  if exists(select 1 from public.story_memory_checkpoints where story_id=sid) then raise exception 'Stale checkpoint survived selection change'; end if;
  if not public.commit_story_memory_from_snapshot(sid,ids,array[vid],'selected summary','scene','facts') then raise exception 'Valid selected snapshot rejected'; end if;
  if not exists(select 1 from public.story_memory_checkpoints where story_id=sid and source_version_id=vid and summary='selected summary') then raise exception 'Version provenance missing'; end if;
  -- Selected checkpoint is round-tripped with a remapped source version.
  snapshot:=jsonb_set(snapshot,'{assistant_versions,0,is_selected}','true');
  snapshot:=jsonb_set(snapshot,'{memory_checkpoint,source_version_id}','"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"');
  sid2:=public.restore_story_export('33333333-3333-4333-8333-333333333333','Selected restore',snapshot,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa29');
  if not exists(select 1 from public.story_memory_checkpoints c join public.assistant_response_versions v on c.source_version_id=v.id
    where c.story_id=sid2 and v.story_id=sid2 and v.is_selected and v.assistant_message_id=c.last_processed_message_id and v.id<>'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1')
    then raise exception 'Selected source version not remapped'; end if;
  perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
  failed:=false;
  begin
    perform public.restore_story_export('33333333-3333-4333-8333-333333333334','Private',jsonb_set(snapshot,'{character,id}','"33333333-3333-4333-8333-333333333334"'),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa39');
  exception when others then failed:=true; end;
  if not failed then raise exception 'Foreign character restore accepted'; end if;
  if public.commit_story_memory_from_snapshot(sid,ids,'{}','foreign','scene','facts') then raise exception 'Foreign memory accepted'; end if;
  if exists(select 1 from public.messages where story_id=sid) then raise exception 'Foreign import exposed'; end if;
end $$;
reset role;
