begin;
insert into auth.users(id) values ('91000000-0000-4000-8000-000000000001'),('91000000-0000-4000-8000-000000000002');
insert into public.characters(id,user_id,name) values ('91000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000001','Test character');
insert into public.personas(id,user_id,name) values
 ('91000000-0000-4000-8000-000000000004','91000000-0000-4000-8000-000000000001','Persona one'),
 ('91000000-0000-4000-8000-000000000005','91000000-0000-4000-8000-000000000002','Other account');
insert into public.stories(id,user_id,character_id,title) values
 ('91000000-0000-4000-8000-000000000006','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000003','Story A'),
 ('91000000-0000-4000-8000-000000000007','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000003','Story B');
set local role authenticated;
set local request.jwt.claim.sub='91000000-0000-4000-8000-000000000001';
set local request.jwt.claim.role='authenticated';
do $$
declare u uuid:=auth.uid(); c uuid:='91000000-0000-4000-8000-000000000003';
 a uuid:='91000000-0000-4000-8000-000000000006'; b uuid:='91000000-0000-4000-8000-000000000007';
 p jsonb:='{"persona":"91000000-0000-4000-8000-000000000004","thoughts":false,"knowledge":"natural","supporting":"participative","provider":"auto","visualMode":"off","visualFrequency":"normal"}';
 rejected boolean;
begin
 insert into public.chat_preferences values (u,c,c,null,p),(u,a,c,a,p),(u,b,c,b,jsonb_set(p,'{persona}','"none"'));
 update public.chat_preferences set preferences=jsonb_set(p,'{knowledge}','"established"') where conversation_id=a;
 if (select preferences->>'knowledge' from public.chat_preferences where conversation_id=b)<>'natural' then raise exception 'Stories mixed'; end if;
 rejected:=false;
 begin update public.chat_preferences set preferences=jsonb_set(p,'{persona}','"91000000-0000-4000-8000-000000000005"') where conversation_id=a; exception when insufficient_privilege then rejected:=true; end;
 if not rejected then raise exception 'Foreign persona accepted'; end if;
 perform set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
 if exists(select 1 from public.chat_preferences) then raise exception 'Cross-account read'; end if;
 rejected:=false;
 begin insert into public.chat_preferences values(auth.uid(),c,c,null,p); exception when insufficient_privilege then rejected:=true; end;
 if not rejected then raise exception 'Cross-account write'; end if;
end $$;
reset role;
rollback;
