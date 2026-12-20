import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Fail closed if an old character-addressed client could mix different stories. */
export async function resolveLegacyStory(
  db: SupabaseClient<Database>,
  userId: string,
  characterId: string,
): Promise<string | null> {
  const { data, error } = await db
    .from("stories")
    .select("id,is_legacy,archived_at")
    .eq("user_id", userId)
    .eq("character_id", characterId)
    .limit(2);
  if (error) throw new Error("Não foi possível verificar o isolamento desta conversa.");
  if (!data?.length) return null;
  const story = data[0];
  if (data.length !== 1 || !story || !story.is_legacy || story.archived_at) {
    throw new Error("Acesse esta conversa pela biblioteca de histórias.");
  }
  return story.id;
}

/** No story yet means no accessible history (story_id is mandatory). */
export function scopeConversation<
  T extends { eq(column: "story_id", value: string): T; is(column: "story_id", value: null): T },
>(query: T, storyId: string | null): T {
  return storyId === null ? query.is("story_id", null) : query.eq("story_id", storyId);
}
