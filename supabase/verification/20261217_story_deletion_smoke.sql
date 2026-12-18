-- Execute after the existing synthetic story-isolation smoke test.
-- Use separate fabricated story; test as owner and verify derived state.
set role authenticated;
set request.jwt.claim.role='authenticated';
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
insert into public.stories(id,user_id,character_id,title,is_legacy)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','Deletion fixture',false);
insert into public.messages(id,user_id,character_id,story_id,role,content,created_at) values
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','dddddddd-dddd-4ddd-8ddd-dddddddddddd','user','first','2026-01-01'),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','dddddddd-dddd-4ddd-8ddd-dddddddddddd','assistant','second','2026-01-02');
insert into public.story_memory_notes(user_id,character_id,anchor_message_id,source_message_id,category,body)
values ('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','fact','keep this note');
do $$ begin
 if not public.commit_story_memory_checkpoint('dddddddd-dddd-4ddd-8ddd-dddddddddddd','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','summary','scene','facts') then
  raise exception 'Could not create checkpoint'; end if;
 if not public.delete_story_message('dddddddd-dddd-4ddd-8ddd-dddddddddddd','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1') then
  raise exception 'Could not delete first message'; end if;
 if not exists(select 1 from public.story_memory_notes where story_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd' and anchor_message_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2' and source_message_id is null and body='keep this note') then
  raise exception 'Note was lost or has invalid provenance'; end if;
 if exists(select 1 from public.story_memory_checkpoints where story_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd') then
  raise exception 'Stale summary survived deletion'; end if;
 if not public.clear_story_messages('dddddddd-dddd-4ddd-8ddd-dddddddddddd') then raise exception 'Clear failed'; end if;
 if exists(select 1 from public.story_memory_notes where story_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd') or exists(select 1 from public.messages where story_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd') then raise exception 'Clear left conversation state'; end if;
end $$;
reset role;
