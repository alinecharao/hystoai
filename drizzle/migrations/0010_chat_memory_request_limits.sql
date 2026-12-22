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