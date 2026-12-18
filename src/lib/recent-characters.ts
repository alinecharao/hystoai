import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { RecentCharacter } from "@/lib/chat-rail";

export function recentCharactersQuery(userId: string, characterIds: readonly string[]) {
  // The rail and catalog may receive the same characters in a different order.
  const ids = [...new Set(characterIds)].sort();
  return queryOptions({
    queryKey: ["chat-rail-legacy", userId, ids.join("|")],
    staleTime: 60_000,
    queryFn: async (): Promise<RecentCharacter[]> => {
      const results: RecentCharacter[] = [];
      // Only the signed-in account's latest timestamp for each character.
      for (let i = 0; i < ids.length; i += 5) {
        const batch = await Promise.all(ids.slice(i, i + 5).map(async (id) => {
          const { data, error } = await supabase.from("messages")
            .select("created_at").eq("user_id", userId).eq("character_id", id)
            .order("created_at", { ascending: false }).order("id", { ascending: false })
            .limit(1).maybeSingle();
          if (error) throw error;
          return data ? { characterId: id, updatedAt: data.created_at } : null;
        }));
        for (const item of batch) if (item) results.push(item);
      }
      return results;
    },
  });
}
