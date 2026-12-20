-- Ephemeral canonical database only. Existing smoke accounts are reused.
grant select,insert on storage.objects to authenticated;
grant select on storage.objects to anon;
grant usage on schema storage to authenticated,anon;
insert into storage.objects(bucket_id,name) values
 ('character-photos','10000000-0000-4000-8000-000000000001/a.jpg'),
 ('persona-photos','10000000-0000-4000-8000-000000000002/b.jpg');
do $$ begin
 if exists(select 1 from storage.buckets where id in ('character-photos','persona-photos') and (public or file_size_limit<>5242880)) then raise exception 'Public or unbounded portrait bucket'; end if;
 if has_function_privilege('anon','public.reserve_ai_request(text)','EXECUTE') then raise exception 'Anonymous quota RPC'; end if;
 if has_table_privilege('authenticated','public.ai_request_limits','UPDATE') then raise exception 'Writable quota table'; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
set request.jwt.claim.role='authenticated';
do $$ begin
 if (select count(*) from storage.objects where bucket_id in ('character-photos','persona-photos'))<>1 then raise exception 'Foreign portrait exposed'; end if;
 for i in 1..120 loop
   if not public.reserve_ai_request('chat') then raise exception 'Unexpected chat cap'; end if;
 end loop;
 if public.reserve_ai_request('chat') then raise exception 'Chat cap exceeded'; end if;
 for i in 1..12 loop
   if not public.reserve_ai_request('memory') then raise exception 'Unexpected memory cap'; end if;
 end loop;
 if public.reserve_ai_request('memory') or public.reserve_ai_request('invalid') then raise exception 'Memory cap or operation invalid'; end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 if not public.reserve_ai_request('chat') then raise exception 'Other owner incorrectly blocked'; end if;
 if (select count(*) from storage.objects where bucket_id in ('character-photos','persona-photos'))<>1 then raise exception 'Owner portrait unavailable'; end if;
end $$;
reset role;
set role anon;
do $$ begin
 if exists(select 1 from storage.objects where bucket_id in ('character-photos','persona-photos')) then raise exception 'Anonymous media read'; end if;
end $$;
reset role;
do $$ begin
 if has_function_privilege('authenticated','public.reserve_visual_generation(uuid)','EXECUTE')
 or has_function_privilege('authenticated','public.reserve_visual_generation_for_user(uuid,uuid)','EXECUTE')
 or has_function_privilege('anon','public.reserve_visual_generation_for_user(uuid,uuid)','EXECUTE')
 then raise exception 'Global visual quota still accessible from client'; end if;
end $$;
set role service_role;
do $$
declare u uuid:='10000000-0000-4000-8000-000000000001'; r uuid:=gen_random_uuid();
begin
 if not public.reserve_visual_generation_for_user(u,r) or public.reserve_visual_generation_for_user(u,r) then raise exception 'Visual reservation replay failure'; end if;
 if not public.reserve_visual_generation_for_user(u,gen_random_uuid()) or not public.reserve_visual_generation_for_user(u,gen_random_uuid())
 or public.reserve_visual_generation_for_user(u,gen_random_uuid()) then raise exception 'Visual owner cap failure'; end if;
end $$;
reset role;
