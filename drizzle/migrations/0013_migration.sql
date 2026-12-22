-- Read-only batching; no changes to narrative rows or existing grants.
create index if not exists messages_owner_character_latest_idx
 on public.messages(user_id,character_id,created_at desc,id desc);
create index if not exists stories_owner_active_activity_idx
 on public.stories(user_id,updated_at desc,id desc) where archived_at is null;

-- At most 200 indexed latest-row lookups in one round trip. Filter by caller,
-- even for presets shared with other accounts; RLS remains in effect.
create or replace function public.recent_character_activity(p_character_ids uuid[])
returns table(character_id uuid,updated_at timestamptz)
language sql stable security invoker set search_path=''
as $$
 select c.id,m.created_at
 from public.characters c
 join (select distinct x.id from unnest(p_character_ids) x(id)) requested on requested.id=c.id
 cross join lateral(select msg.created_at from public.messages msg
    where msg.user_id=auth.uid() and msg.character_id=c.id
    order by msg.created_at desc,msg.id desc limit 1) m
 where auth.uid() is not null and cardinality(p_character_ids) between 1 and 200
 and (c.user_id=auth.uid() or c.user_id is null);
$$;
revoke all on function public.recent_character_activity(uuid[]) from public,anon;
grant execute on function public.recent_character_activity(uuid[]) to authenticated;

-- Only selected text crosses the network. Historical alternative counts and
-- IDs of the last response support the existing picker; original/obsolete text
-- is fetched on demand by the version dialog with owner + story scope.
create or replace function public.chat_version_overview(p_story_id uuid,p_assistant_ids uuid[],p_latest_id uuid)
returns table(assistant_message_id uuid,version_count integer,selected_id uuid,selected_content text,version_ids uuid[])
language sql stable security invoker set search_path=''
as $$
 select v.assistant_message_id,count(*)::integer,
   (max(v.id::text) filter(where v.is_selected))::uuid,
   max(v.content) filter(where v.is_selected),
   coalesce(array_agg(v.id order by v.created_at,v.id) filter(where v.assistant_message_id=p_latest_id),'{}'::uuid[])
 from public.assistant_response_versions v
 join public.stories s on s.id=v.story_id and s.user_id=v.user_id
 where auth.uid() is not null and v.user_id=auth.uid() and v.story_id=p_story_id
 and cardinality(p_assistant_ids) between 1 and 100
 and v.assistant_message_id=any(p_assistant_ids)
 group by v.assistant_message_id;
$$;
revoke all on function public.chat_version_overview(uuid,uuid[],uuid) from public,anon;
grant execute on function public.chat_version_overview(uuid,uuid[],uuid) to authenticated;
notify pgrst,'reload schema';
