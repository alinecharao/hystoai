import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { chatStorage, personaKey, providerKey, thoughtsKey } from "@/lib/chat-local-storage";
import {
  parseCharacterKnowledgeMode,
  characterKnowledgeStorageKey,
} from "@/lib/character-knowledge";
import { parseSupportingCastMode, supportingCastStorageKey } from "@/lib/supporting-cast";
import { isUuid } from "@/lib/chat-validation";
import { readVisualPrefs, visualStorageKey } from "@/lib/visual-capture";

const PROVIDERS = ["auto", "gemini", "groq", "openrouter", "kimi", "openai"] as const;
export type AiProvider = (typeof PROVIDERS)[number];
export const chatProviderKey = (user: string, id: string) => `hysto-chat-provider-v1:${user}:${id}`;
const saveQueues = new Map<string, Promise<void>>();
const dirtyKey = (user: string, id: string) => `hysto-chat-preferences-dirty-v1:${user}:${id}`;

export function parseChatPreferences(value: unknown) {
  const v = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const visual = readVisualPrefs(
    JSON.stringify({ mode: v["visualMode"], frequency: v["visualFrequency"] }),
  );
  return {
    persona: v["persona"] === "none" || isUuid(v["persona"]) ? v["persona"] : null,
    thoughts: v["thoughts"] !== false,
    knowledge: parseCharacterKnowledgeMode(v["knowledge"]),
    supporting: parseSupportingCastMode(v["supporting"]),
    provider: PROVIDERS.includes(v["provider"] as AiProvider)
      ? (v["provider"] as AiProvider)
      : ("auto" as AiProvider),
    visualMode: visual.mode,
    visualFrequency: visual.frequency,
  };
}
export type ChatPreferences = ReturnType<typeof parseChatPreferences>;

export function readLocalChatPreferences(user: string, id: string, legacyId?: string) {
  const read = (key: (u: string, i: string) => string) =>
    chatStorage.getItem(key(user, id)) ??
    (legacyId ? chatStorage.getItem(key(user, legacyId)) : null);
  const visual = readVisualPrefs(read(visualStorageKey));
  return parseChatPreferences({
    persona: read(personaKey),
    thoughts: read(thoughtsKey) !== "false",
    knowledge: read(characterKnowledgeStorageKey),
    supporting: read(supportingCastStorageKey),
    provider: read(chatProviderKey) ?? chatStorage.getItem(providerKey(user)),
    visualMode: visual.mode,
    visualFrequency: visual.frequency,
  });
}

function writeLocal(user: string, id: string, p: ChatPreferences) {
  if (p.persona !== null) chatStorage.setItem(personaKey(user, id), p.persona);
  else chatStorage.removeItem(personaKey(user, id));
  chatStorage.setItem(thoughtsKey(user, id), String(p.thoughts));
  chatStorage.setItem(characterKnowledgeStorageKey(user, id), p.knowledge);
  chatStorage.setItem(supportingCastStorageKey(user, id), p.supporting);
  chatStorage.setItem(chatProviderKey(user, id), p.provider);
  chatStorage.setItem(
    visualStorageKey(user, id),
    JSON.stringify({ mode: p.visualMode, frequency: p.visualFrequency }),
  );
}

/** ChatWindow is keyed by account + conversation. Never hydrate a different chat. */
export function useChatPreferences(
  user: string,
  character: string,
  story?: { id: string; is_legacy: boolean },
) {
  const id = story?.id ?? character;
  const legacyId = story?.is_legacy ? character : undefined;
  const [value, setValue] = useState(() => readLocalChatPreferences(user, id, legacyId));
  const current = useRef(value);
  const revision = useRef(0);
  const [ready, setReady] = useState(false);
  const [syncState, setSyncState] = useState<"loading" | "saving" | "synced" | "local">("loading");
  const scope = dirtyKey(user, id);
  const mounted = useRef(true);
  const save = (p: ChatPreferences, version: number) => {
    writeLocal(user, id, p);
    const token = crypto.randomUUID();
    chatStorage.setItem(scope, token);
    if (mounted.current) setSyncState("saving");
    const queued = (saveQueues.get(scope) ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        try {
          const { error } = await supabase.from("chat_preferences").upsert(
            {
              user_id: user,
              conversation_id: id,
              character_id: character,
              story_id: story?.id ?? null,
              preferences: p,
            },
            { onConflict: "user_id,conversation_id" },
          );
          if (error) throw error;
          if (revision.current === version && chatStorage.getItem(scope) === token) {
            chatStorage.removeItem(scope);
            if (mounted.current) setSyncState("synced");
          }
        } catch {
          if (mounted.current && revision.current === version) setSyncState("local");
        }
      });
    saveQueues.set(scope, queued);
    void queued.finally(() => {
      if (saveQueues.get(scope) === queued) saveQueues.delete(scope);
    });
  };
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const load = async () => {
      try {
        const { data, error } = await supabase
          .from("chat_preferences")
          .select("preferences")
          .eq("user_id", user)
          .eq("conversation_id", id)
          .maybeSingle();
        if (cancelled) return;
        if (error) throw error;
        if (revision.current !== 0) return;
        const dirty = chatStorage.getItem(scope) !== null;
        if (dirty || !data) {
          // Existing local values and legacy preferences are migrated on demand.
          if (
            !dirty &&
            legacyId &&
            !data &&
            chatStorage.getItem(personaKey(user, id)) === null &&
            chatStorage.getItem(personaKey(user, legacyId)) === null
          ) {
            const legacy = await supabase
              .from("chat_preferences")
              .select("preferences")
              .eq("user_id", user)
              .eq("conversation_id", legacyId)
              .maybeSingle();
            if (cancelled || revision.current !== 0) return;
            if (!legacy.error && legacy.data) {
              const next = parseChatPreferences(legacy.data.preferences);
              current.current = next;
              setValue(next);
            }
          }
          save(current.current, revision.current);
        } else {
          const next = parseChatPreferences(data.preferences);
          current.current = next;
          setValue(next);
          writeLocal(user, id, next);
          setSyncState("synced");
        }
      } catch {
        if (!cancelled && revision.current === 0) setSyncState("local");
      } finally {
        if (!cancelled) setReady(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
      mounted.current = false;
    };
    // The keyed chat instance owns the entire lifetime of the save queue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, id]);
  const update = (patch: Partial<ChatPreferences>) => {
    const next = parseChatPreferences({ ...current.current, ...patch });
    current.current = next;
    setValue(next);
    save(next, ++revision.current);
  };
  return { value, update, ready, syncState };
}
