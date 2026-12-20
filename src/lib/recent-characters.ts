import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { RecentCharacter } from "@/lib/chat-rail";

export const RECENT_ACTIVITY_BATCH = 200;
export function recentCharactersQuery(userId: string, characterIds: readonly string[]) {
  const ids = [...new Set(characterIds)].sort();
  return queryOptions({
    queryKey: ["chat-rail-legacy", userId, ids.join("|")],
    staleTime: 60_000,
    queryFn: async ({ signal }): Promise<RecentCharacter[]> => {
      const results: RecentCharacter[] = [];
      for (let i = 0; i < ids.length; i += RECENT_ACTIVITY_BATCH) {
        const { data, error } = await supabase
          .rpc("recent_character_activity", {
            p_character_ids: ids.slice(i, i + RECENT_ACTIVITY_BATCH),
          })
          .abortSignal(signal);
        // An older database may not have the additive read migration yet.
        // Only the missing-function error may use the previous scoped lookup.
        if (error?.code === "PGRST202" || error?.code === "42883") {
          for (let start = i; start < ids.length; start += 5) {
            const batch = await Promise.all(
              ids.slice(start, start + 5).map(async (id) => {
                const { data, error } = await supabase
                  .from("messages")
                  .select("created_at")
                  .eq("user_id", userId)
                  .eq("character_id", id)
                  .order("created_at", { ascending: false })
                  .order("id", { ascending: false })
                  .limit(1)
                  .abortSignal(signal)
                  .maybeSingle();
                if (error) throw error;
                return data ? { characterId: id, updatedAt: data.created_at } : null;
              }),
            );
            for (const item of batch) if (item) results.push(item);
          }
          return results;
        }
        if (error) throw error;
        for (const item of data ?? [])
          results.push({ characterId: item.character_id, updatedAt: item.updated_at });
      }
      return results;
    },
  });
}
