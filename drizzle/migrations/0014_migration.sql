-- Save a persona and change the account default in one transaction.
-- Invoker rights retain RLS; owner is always auth.uid(), never input JSON.
create or replace function public.save_persona_atomic(p_id uuid, p_data jsonb)
returns uuid
language plpgsql
security invoker
set search_path=''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_data record;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then
    raise exception 'Invalid persona' using errcode='22023';
  end if;
  select * into v_data from jsonb_to_record(p_data) as x(
    name text, description text, photo_url text, gender text, age integer,
    role_description text, likes text, dislikes text, boundaries text, is_default boolean
  );
  if v_data.name is null or char_length(btrim(v_data.name)) not between 1 and 80
    or char_length(coalesce(v_data.description,'')) > 6000
    or char_length(coalesce(v_data.role_description,'')) > 6000
    or (v_data.age is not null and v_data.age not between 1 and 120)
    or v_data.is_default is null then
    raise exception 'Invalid persona data' using errcode='22023';
  end if;
  -- Serialize changes even for users with no existing persona to lock.
  perform pg_advisory_xact_lock(hashtextextended('hysto:persona:'||v_uid::text,0));
  if p_id is not null then
    perform 1 from public.personas where id=p_id and user_id=v_uid for update;
    if not found then raise exception 'Persona not found' using errcode='P0002'; end if;
  end if;
  if v_data.is_default then
    update public.personas set is_default=false, updated_at=now()
    where user_id=v_uid and is_default and id is distinct from p_id;
  end if;
  if p_id is null then
    insert into public.personas(user_id,name,description,photo_url,gender,age,role_description,likes,dislikes,boundaries,is_default)
    values(v_uid,btrim(v_data.name),coalesce(v_data.description,''),coalesce(v_data.photo_url,''),coalesce(v_data.gender,''),
      v_data.age,coalesce(v_data.role_description,''),coalesce(v_data.likes,''),coalesce(v_data.dislikes,''),
      coalesce(v_data.boundaries,''),v_data.is_default) returning id into v_id;
  else
    update public.personas set name=btrim(v_data.name),description=coalesce(v_data.description,''),
      photo_url=coalesce(v_data.photo_url,''),gender=coalesce(v_data.gender,''),age=v_data.age,
      role_description=coalesce(v_data.role_description,''),likes=coalesce(v_data.likes,''),
      dislikes=coalesce(v_data.dislikes,''),boundaries=coalesce(v_data.boundaries,''),
      is_default=v_data.is_default,updated_at=now()
    where id=p_id and user_id=v_uid returning id into v_id;
  end if;
  if v_id is null then raise exception 'Persona not saved' using errcode='P0002'; end if;
  return v_id;
end;
$$;
revoke all on function public.save_persona_atomic(uuid,jsonb) from public,anon;
grant execute on function public.save_persona_atomic(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
