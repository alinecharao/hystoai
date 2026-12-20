-- Uses isolated accounts and restored stories from earlier synthetic smoke.
-- Add an unselected version to verify it never crosses the overview RPC.
insert into public.assistant_response_versions(user_id,character_id,story_id,assistant_message_id,content,is_selected)
 select v.user_id,v.character_id,v.story_id,v.assistant_message_id,repeat('UNSELECTED_PRIVATE_TEXT ',100),false
 from public.assistant_response_versions v join public.stories s on s.id=v.story_id
 where s.is_legacy and v.user_id='10000000-0000-4000-8000-000000000001' and v.is_selected;
do $$ begin
 if has_function_privilege('anon','public.recent_character_activity(uuid[])','EXECUTE')
 or has_function_privilege('anon','public.chat_version_overview(uuid,uuid[],uuid)','EXECUTE')
 then raise exception 'Unauthenticated performance RPC'; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
set request.jwt.claim.role='authenticated';
do $$
declare uid uuid:=auth.uid(); cid uuid; sid uuid; mid uuid; expected timestamptz; ids uuid[];
  row_data record; max_seen timestamptz;
begin
 select id,character_id into sid,cid from public.stories where user_id=uid and is_legacy;
 select id,created_at into mid,expected from public.messages where story_id=sid and user_id=uid order by created_at desc,id desc limit 1;
 select array_agg(id) into ids from public.characters where user_id=uid;
 select updated_at into max_seen from public.recent_character_activity(array[cid,cid]);
 if max_seen is distinct from expected or (select count(*) from public.recent_character_activity(ids))<>2 then raise exception 'Incorrect recent activity or duplicates'; end if;
 if exists(select 1 from public.recent_character_activity(array_fill(cid,array[201]))) then raise exception 'Unbounded activity request'; end if;
 select * into row_data from public.chat_version_overview(sid,array[mid],mid);
 if row_data.version_count<>2 or cardinality(row_data.version_ids)<>2 or row_data.selected_content<>'alternative'
 or row_data.selected_id is null or row_data.selected_content like '%UNSELECTED_PRIVATE_TEXT%' then raise exception 'Wrong latest version metadata'; end if;
 select * into row_data from public.chat_version_overview(sid,array[mid],null);
 if row_data.version_count<>2 or cardinality(row_data.version_ids)<>0 or row_data.selected_content<>'alternative' then raise exception 'Historical alternatives not compact'; end if;
 if exists(select 1 from public.chat_version_overview(sid,array_fill(mid,array[101]),mid)) then raise exception 'Unbounded version request'; end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 if exists(select 1 from public.recent_character_activity(ids))
 or exists(select 1 from public.chat_version_overview(sid,array[mid],mid)) then raise exception 'Foreign account metadata exposed'; end if;
end $$;
reset role;
