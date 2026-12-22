begin;
insert into auth.users(id) values ('92000000-0000-4000-8000-000000000001'),('92000000-0000-4000-8000-000000000002');
insert into public.characters(id,user_id,name) values
 ('92000000-0000-4000-8000-000000000003','92000000-0000-4000-8000-000000000001','Existing character');
do $$ begin
  if exists(select 1 from public.characters where id='92000000-0000-4000-8000-000000000003'
    and (hidden_truth<>'' or story_rules<>'')) then raise exception 'Legacy defaults invalid'; end if;
  begin
    insert into public.characters(name,hidden_truth) values('Unsafe preset','secret');
    raise exception 'Preset accepted private fields';
  exception when check_violation then null; end;
end $$;
grant select,insert,update on public.characters to authenticated;
set local role authenticated;
set local request.jwt.claim.sub='92000000-0000-4000-8000-000000000001';
set local request.jwt.claim.role='authenticated';
do $$
declare cid uuid:='92000000-0000-4000-8000-000000000003'; snapshot jsonb; restored jsonb; clone uuid;
begin
  update public.characters set hidden_truth='Private truth', story_rules='Private rules' where id=cid;
  if not exists(select 1 from public.characters where id=cid and hidden_truth='Private truth' and story_rules='Private rules')
    then raise exception 'Owner write failed'; end if;
  snapshot:=public.export_account_text_backup();
  if not (snapshot->'characters' @> '[{"hidden_truth":"Private truth","story_rules":"Private rules"}]'::jsonb)
    then raise exception 'Backup lost private fields'; end if;
  restored:=public.restore_account_text_backup(snapshot,gen_random_uuid());
  clone:=(restored->'characters'->>cid::text)::uuid;
  if not exists(select 1 from public.characters where id=clone and hidden_truth='Private truth' and story_rules='Private rules')
    then raise exception 'Restore lost private fields'; end if;
  update public.characters set hidden_truth='',story_rules='' where id=clone;
  if not exists(select 1 from public.characters where id=clone and hidden_truth='' and story_rules='')
    then raise exception 'Clearing fields failed'; end if;
  -- A backup from before these optional fields existed must still restore.
  snapshot:=jsonb_set(snapshot,'{characters,0}',(snapshot->'characters'->0)-'hidden_truth'-'story_rules');
  restored:=public.restore_account_text_backup(snapshot,gen_random_uuid());
  clone:=(restored->'characters'->>cid::text)::uuid;
  if not exists(select 1 from public.characters where id=clone and hidden_truth='' and story_rules='')
    then raise exception 'Old backup compatibility failed'; end if;
  perform set_config('request.jwt.claim.sub','92000000-0000-4000-8000-000000000002',true);
  if exists(select 1 from public.characters where id=cid or id=clone) or
     (public.export_account_text_backup()::text like '%Private truth%')
    then raise exception 'Private fields exposed to another account'; end if;
end $$;
reset role;
rollback;
