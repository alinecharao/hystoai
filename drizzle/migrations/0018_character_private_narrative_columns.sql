alter table public.characters
  add column if not exists hidden_truth text not null default '',
  add column if not exists story_rules text not null default '';

alter table public.characters drop constraint if exists characters_private_narrative_owner;
alter table public.characters add constraint characters_private_narrative_owner
  check (user_id is not null or (hidden_truth = '' and story_rules = ''));

notify pgrst, 'reload schema';