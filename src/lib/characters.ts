import { resolveLegacyStory, scopeConversation } from "@/lib/legacy-story";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type EditableCharacter = Database["public"]["Tables"]["characters"]["Row"];
export type Character = Omit<EditableCharacter, "hidden_truth" | "story_rules">;
export type CharacterSummary = Pick<
  Character,
  | "id"
  | "name"
  | "avatar"
  | "image_url"
  | "user_id"
  | "gender"
  | "tags"
  | "description"
  | "opening_scene"
  | "created_at"
>;

export const SCENE_COMMANDS = [
  {
    id: "continue",
    label: "Continuar",
    description:
      "Prossiga naturalmente do ponto atual, sem forçar acontecimentos ou controlar a persona.",
    icon: "→",
  },
  {
    id: "advance",
    label: "/Algo Acontece",
    description: "Introduza um desenvolvimento lógico que se encaixe na cena atual.",
    icon: "💗",
  },
  {
    id: "new-scene",
    label: "/Pular adiante",
    description: "Avance o tempo até a próxima cena interessante.",
    icon: "💗",
  },
  {
    id: "closer",
    label: "/Aproxime a gente",
    description:
      "Aprofunde a conexão por meio da vulnerabilidade, da confiança ou de um momento pessoal.",
    icon: "💗",
  },
  {
    id: "lead",
    label: "/Você lidera",
    description: "Inicie o que acontece em seguida.",
    icon: "💗",
  },
  {
    id: "emotion",
    label: "/Adicione uma emoção",
    description: "Introduza um risco ou perigo empolgante que se encaixe na cena atual.",
    icon: "💗",
  },
  {
    id: "admirer",
    label: "/Conheça um admirador",
    description: "Alguém novo aparece e se interessa por você.",
    icon: "💗",
  },
  {
    id: "luck",
    label: "/Rolagem da Sorte",
    description: "Role os dados — a sorte decide o que acontece em seguida.",
    icon: "💗",
  },
] as const;

export type SceneCommandId = (typeof SCENE_COMMANDS)[number]["id"];

export const commandMarker = (id: SceneCommandId) => `[[cmd:${id}]]`;

export function parseCommand(text: string) {
  const m = text.match(/^\[\[cmd:([a-z-]+)\]\]$/);
  if (!m) return null;
  return SCENE_COMMANDS.find((c) => c.id === m[1]) ?? null;
}

export {
  stripNarrativeControlTags,
  parseNarrativeSegments,
  type NarrativeSegment,
} from "@/lib/narrative-segments";

export const charactersQuery = (userId: string) =>
  queryOptions({
    queryKey: ["characters", userId],
    staleTime: 60_000,
    queryFn: async ({ signal }): Promise<CharacterSummary[]> => {
      const all: CharacterSummary[] = [];
      const pageSize = 200;
      for (let start = 0; ; start += pageSize) {
        const { data, error } = await supabase
          .from("characters")
          .select(
            "id,name,avatar,image_url,user_id,gender,tags,description,opening_scene,created_at",
          )
          .or(`user_id.eq.${userId},user_id.is.null`)
          .order("user_id", { nullsFirst: false })
          .order("created_at")
          .order("id")
          .range(start, start + pageSize - 1)
          .abortSignal(signal);
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length < pageSize) return all;
      }
    },
  });

export const characterQuery = (id: string, userId: string) =>
  queryOptions({
    queryKey: ["character", id, userId],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("characters")
        .select(
          "id,user_id,name,avatar,image_url,gender,tags,description,opening_scene,background,created_at,greeting,instructions,personality,tagline",
        )
        .eq("id", id)
        .or(`user_id.eq.${userId},user_id.is.null`)
        .single();
      if (error) throw error;
      return data;
    },
  });

// Only the editor fetches the private narrative fields. Separate cache from chat/cards.
export const characterEditQuery = (id: string, userId: string) =>
  queryOptions({
    queryKey: ["character-edit", id, userId],
    staleTime: 0,
    queryFn: async (): Promise<EditableCharacter> => {
      const { data, error } = await supabase
        .from("characters")
        .select("*")
        .eq("id", id)
        .eq("user_id", userId)
        .single();
      if (error) throw error;
      return data;
    },
  });

export const messagesQuery = (characterId: string, userId: string) =>
  queryOptions({
    queryKey: ["messages", characterId, userId],
    queryFn: async () => {
      const storyId = await resolveLegacyStory(supabase, userId, characterId);
      const { data, error } = await scopeConversation(
        supabase.from("messages").select("id, role, content, reply_to_message_id"),
        storyId,
      )
        .eq("user_id", userId)
        .eq("character_id", characterId)
        // Supabase returns at most 1,000 rows by default. Fetch newest first,
        // otherwise long stories display only old messages and appear to lose history.
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100);
      if (error) throw error;
      return [...(data ?? [])].reverse();
    },
    staleTime: 0,
  });
