-- Additive security controls. Apply in a homologation DB before deployment.
-- Existing objects and URL fields are preserved. Previously issued signed URLs
-- are not revoked by this policy; rotating those objects needs a separate rollout.
update storage.buckets set public=false,file_size_limit=5242880,
 allowed_mime_types=array['image/jpeg','image/png','image/webp']
 where id in ('character-photos','persona-photos');
drop policy if exists "character photos readable by signed in" on storage.objects;
drop policy if exists "Read persona portraits" on storage.objects;
drop policy if exists hysto_portraits_owner_select on storage.objects;
create policy hysto_portraits_owner_select on storage.objects for select to authenticated
 using (bucket_id in ('character-photos','persona-photos') and (storage.foldername(name))[1]=auth.uid()::text);

-- All callers use their own UID; state is writable only through the function.
-- Fixed UTC windows, one counter per account and operation (bounded storage).
create table if not exists public.ai_request_limits(
 user_id uuid not null references auth.users(id) on delete cascade,
 operation text not null check(operation in ('chat','memory')),
 window_start timestamptz not null,
 used integer not null check(used>0),
 primary key(user_id,operation)
);
alter table public.ai_request_limits enable row level security;
revoke all on public.ai_request_limits from public,anon,authenticated;
create or replace function public.reserve_ai_request(p_operation text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare uid uuid:=auth.uid(); start_at timestamptz:=date_trunc('hour',now(),'UTC'); max_count integer; reserved integer;
begin
 if uid is null or p_operation is null or p_operation not in ('chat','memory') then return false; end if;
 max_count:=case p_operation when 'chat' then 120 else 12 end;
 insert into public.ai_request_limits(user_id,operation,window_start,used)
 values(uid,p_operation,start_at,1)
 on conflict(user_id,operation) do update
 set window_start=excluded.window_start,
 used=case when public.ai_request_limits.window_start=excluded.window_start then public.ai_request_limits.used+1 else 1 end
 where public.ai_request_limits.window_start<excluded.window_start or
 (public.ai_request_limits.window_start=excluded.window_start and public.ai_request_limits.used<max_count)
 returning used into reserved;
 return reserved is not null;
end $$;
revoke all on function public.reserve_ai_request(text) from public,anon;
grant execute on function public.reserve_ai_request(text) to authenticated;
notify pgrst,'reload schema';

-- The original authenticated quota RPC allowed a caller to burn the global
-- image allotment without using the application. Restrict global reservations
-- to the trusted server after it validates the caller and source message.
revoke execute on function public.reserve_visual_generation(uuid) from public,anon,authenticated;
create or replace function public.reserve_visual_generation_for_user(p_user_id uuid,p_request_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_day date:=(now() at time zone 'UTC')::date;
begin
 if p_user_id is null or p_request_id is null or not exists(select 1 from auth.users where id=p_user_id) then return false; end if;
 perform pg_advisory_xact_lock(191981,(v_day-date '2000-01-01')::int);
 if exists(select 1 from public.visual_generation_reservations where id=p_request_id)
 or (select count(*) from public.visual_generation_reservations where utc_day=v_day and user_id=p_user_id)>=3
 or (select count(*) from public.visual_generation_reservations where utc_day=v_day)>=30 then return false; end if;
 insert into public.visual_generation_reservations(id,user_id,utc_day) values(p_request_id,p_user_id,v_day);
 return true;
end $$;
revoke all on function public.reserve_visual_generation_for_user(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_visual_generation_for_user(uuid,uuid) to service_role;
notify pgrst,'reload schema';
