-- Restrict global reservations to the trusted server after it validates the caller and source message.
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