-- Persistent chat-specific preferences. Legacy chats can be configured before
-- the first message creates a story; independent stories are scoped separately.
create table if not exists public.chat_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null,
  character_id uuid not null references public.characters(id) on delete cascade,
  story_id uuid,
  preferences jsonb not null,
  primary key(user_id,conversation_id),
  constraint chat_preferences_scope check (conversation_id = coalesce(story_id,character_id)),
  constraint chat_preferences_story_fk foreign key (story_id,user_id,character_id)
    references public.stories(id,user_id,character_id) on delete cascade,
  constraint chat_preferences_valid check (
    jsonb_typeof(preferences) = 'object' and octet_length(preferences::text) <= 2048
    and preferences ?& array['persona','thoughts','knowledge','supporting','provider','visualMode','visualFrequency']
    and jsonb_typeof(preferences->'thoughts') = 'boolean'
    and (preferences->>'persona' is null or preferences->>'persona'='none' or
      preferences->>'persona' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    and coalesce(preferences->>'knowledge','') in ('cautious','natural','established')
    and coalesce(preferences->>'supporting','') in ('discreet','balanced','participative')
    and coalesce(preferences->>'provider','') in ('auto','gemini','groq','openrouter','kimi','openai')
    and coalesce(preferences->>'visualMode','') in ('off','image','image-video')
    and coalesce(preferences->>'visualFrequency','') in ('rare','normal','frequent')
  )
);
alter table public.chat_preferences enable row level security;
revoke all on public.chat_preferences from public, anon;
grant select, insert, update, delete on public.chat_preferences to authenticated;
drop policy if exists "Own accessible chat preferences" on public.chat_preferences;
create policy "Own accessible chat preferences" on public.chat_preferences
  for all to authenticated using (user_id=(select auth.uid()))
  with check (
    user_id=(select auth.uid())
    and exists (select 1 from public.characters c where c.id=chat_preferences.character_id and (c.user_id is null or c.user_id=(select auth.uid())))
    and (story_id is null or exists (select 1 from public.stories s where s.id=chat_preferences.story_id and s.user_id=(select auth.uid()) and s.character_id=chat_preferences.character_id))
    and (preferences->>'persona' is null or preferences->>'persona'='none' or exists (
      select 1 from public.personas p where p.id::text=preferences->>'persona' and p.user_id=(select auth.uid())
    ))
  );
notify pgrst,'reload schema';
