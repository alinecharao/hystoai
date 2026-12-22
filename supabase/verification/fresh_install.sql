-- Canonical fresh-install order for an EMPTY Supabase-compatible database.
-- Run from psql, with ON_ERROR_STOP. Never apply this manifest to a live DB.
-- Historical migrations are retained verbatim. Do not mix independent
-- migration journals or run the optional cutover without reviewing readiness.
\set ON_ERROR_STOP on
do $$ begin if to_regclass('public.characters') is not null or to_regclass('public.messages') is not null then raise exception 'Fresh installation requires an empty application schema'; end if; end $$;
\ir ../migrations/20260927230254_d727f49d-7d97-465f-8e3e-c74b567f2357.sql
\ir ../migrations/20260928031509_f4e0572d-d052-4ef7-8449-d482dd0fe00b.sql
insert into storage.buckets (id, name, public) values ('character-photos', 'character-photos', true) on conflict (id) do nothing;
\ir ../migrations/20260928031544_4e72ff8d-61bc-4c09-84d5-f6bde0519cac.sql
\ir ../migrations/20261010_story_memories.sql
\ir ../../drizzle/migrations/0002_preserve_backup_story_metadata.sql
\ir ../migrations/20261012_personas.sql
\ir ../migrations/20261014_persona_fields.sql
\ir ../migrations/20261014_persona_photo_storage.sql
\ir ../migrations/20261019_chat_reply_uniqueness.sql
\ir ../migrations/20261019_hysto_v2_foundation.sql
\ir ../migrations/20261020_chat_generation_claims.sql
\ir ../migrations/20261022_atomic_chat_user_append.sql
\ir ../migrations/20261023_assistant_response_versions.sql
\ir ../migrations/20261024_atomic_story_memory_checkpoint.sql
\ir ../migrations/20261025_curated_memory_notes.sql
\ir 20261113_story_migration_preflight.sql
\ir ../migrations/20261029_story_isolation_stage1.sql
\ir ../migrations/20261029_story_isolation_stage2_rpcs.sql
\ir ../migrations/20261029_story_encryption_prepare.sql
\ir ../migrations/20261031_visual_generation_quotas.sql
\ir ../migrations/20261217_story_isolation_deletion_integrity.sql
\ir ../migrations/20261218_story_restore_and_memory.sql
\ir ../migrations/20261220_legacy_memory_and_account_backup.sql
\ir ../migrations/20261221_security_hardening.sql
\ir ../migrations/20261222_performance_reads.sql
\ir ../migrations/20261223_persona_atomic_save.sql
\ir ../migrations/20261224_chat_preferences.sql
\ir ../migrations/20261225_character_private_narrative.sql
\ir 20261113_story_cutover_readiness.sql
