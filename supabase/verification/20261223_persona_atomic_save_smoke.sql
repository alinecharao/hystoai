-- Synthetic accounts, no production records.
insert into auth.users(id) values ('90000000-0000-4000-8000-000000000001'),('90000000-0000-4000-8000-000000000002');
grant select,insert,update on public.personas to authenticated;
grant usage on schema auth to authenticated;
do $$ begin
 if has_function_privilege('anon','public.save_persona_atomic(uuid,jsonb)','EXECUTE') then raise exception 'Anonymous persona write'; end if;
end $$;
-- Inject a database failure after the RPC has cleared the old default.
create function pg_temp.reject_persona_test() returns trigger language plpgsql as $$
begin
 if new.name='Force rollback' then raise exception 'Synthetic write failure' using errcode='23514'; end if;
 return new;
end $$;
create trigger test_persona_write_failure before insert or update on public.personas
for each row execute function pg_temp.reject_persona_test();
set role authenticated;
set request.jwt.claim.sub='90000000-0000-4000-8000-000000000001';
set request.jwt.claim.role='authenticated';
do $$
declare a uuid; b uuid; foreign_id uuid; failed boolean;
begin
 a:=public.save_persona_atomic(null,'{"name":"First","is_default":true}');
 b:=public.save_persona_atomic(null,'{"name":"Second","is_default":false}');
 if not exists(select 1 from public.personas where id=a and is_default) then raise exception 'First default lost'; end if;
 perform public.save_persona_atomic(b,'{"name":"Second edited","is_default":true,"age":25,"photo_url":"test-reference"}');
 if (select count(*) from public.personas where is_default)<>1 or not exists(select 1 from public.personas where id=b and is_default and age=25 and photo_url='test-reference') then raise exception 'Default switch incorrect'; end if;
 failed:=false;
 begin perform public.save_persona_atomic(a,'{"name":"Invalid","is_default":true,"age":121}'); exception when sqlstate '22023' then failed:=true; end;
 if not failed or not exists(select 1 from public.personas where id=b and is_default) then raise exception 'Invalid save lost default'; end if;
 failed:=false;
 begin perform public.save_persona_atomic(a,'{"name":"Force rollback","is_default":true}'); exception when check_violation then failed:=true; end;
 if not failed or not exists(select 1 from public.personas where id=b and is_default) then raise exception 'Transaction failed to restore default'; end if;
 perform set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000002',true);
 foreign_id:=public.save_persona_atomic(null,'{"name":"Other","is_default":true,"user_id":"90000000-0000-4000-8000-000000000001"}');
 failed:=false;
 begin perform public.save_persona_atomic(b,'{"name":"Forbidden","is_default":true}'); exception when no_data_found then failed:=true; end;
 if not failed or not exists(select 1 from public.personas where id=foreign_id and is_default and user_id=auth.uid()) then raise exception 'Foreign write or default lost'; end if;
 perform set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
 if not exists(select 1 from public.personas where id=b and is_default and name='Second edited') then raise exception 'Other account changed'; end if;
 -- Explicit opt out remains supported.
 perform public.save_persona_atomic(b,'{"name":"Second edited","is_default":false}');
 if exists(select 1 from public.personas where is_default) then raise exception 'Opt-out failed'; end if;
end $$;
reset role;
drop trigger test_persona_write_failure on public.personas;
