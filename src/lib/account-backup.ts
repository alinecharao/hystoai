import type { Json } from "@/integrations/supabase/types";
import { isUuid } from "@/lib/chat-validation";
import { chatStorage, personaKey, providerKey, thoughtsKey } from "@/lib/chat-local-storage";
import { chatProviderKey } from "@/lib/chat-preferences";
import { draftKey } from "@/lib/chat-drafts";
import { characterKnowledgeStorageKey } from "@/lib/character-knowledge";
import { supportingCastStorageKey } from "@/lib/supporting-cast";
import { visualStorageKey } from "@/lib/visual-capture";

export const ACCOUNT_BACKUP_MAX_BYTES = 10_000_000;
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const keys = {
  draft: draftKey,
  persona: personaKey,
  provider: chatProviderKey,
  thoughts: thoughtsKey,
  knowledge: characterKnowledgeStorageKey,
  supporting: supportingCastStorageKey,
  visual: visualStorageKey,
};
type Backup = {
  schema: "hysto-account-text-v1";
  characters: Json[];
  personas: Json[];
  stories: Json[];
  browser?: Json;
};
export function parseAccountBackup(input: unknown): Backup {
  const b = record(input);
  if (
    b["schema"] !== "hysto-account-text-v1" ||
    !Array.isArray(b["characters"]) ||
    !Array.isArray(b["personas"]) ||
    !Array.isArray(b["stories"])
  )
    throw new Error("Arquivo de backup da conta inválido.");
  for (const list of [b["characters"], b["personas"], b["stories"]]) {
    if (list.length > 500) throw new Error("O arquivo excede o limite de 500 itens por categoria.");
  }
  for (const s of b["stories"]) {
    const v = record(s);
    if (
      !Array.isArray(v["messages"]) ||
      !Array.isArray(v["assistant_versions"]) ||
      !Array.isArray(v["curated_notes"]) ||
      v["messages"].length > 10000 ||
      v["assistant_versions"].length > 10000 ||
      v["curated_notes"].length > 24
    )
      throw new Error("Uma história possui dados inválidos ou excede o limite de restauração.");
  }
  return input as Backup;
}
export function includeBrowserPreferences(input: Json, user: string): Json {
  const b = record(input);
  const preferences: Record<string, Json> = {};
  for (const entry of Array.isArray(b["stories"]) ? b["stories"] : []) {
    const s = record(record(entry)["story"]),
      c = record(record(entry)["character"]);
    if (!isUuid(s["id"])) continue;
    const id = s["id"];
    const source = s["is_legacy"] === true && isUuid(c["id"]) ? c["id"] : id;
    const values: Record<string, Json> = {};
    for (const [name, key] of Object.entries(keys)) {
      const v = chatStorage.getItem(key(user, id)) ?? chatStorage.getItem(key(user, source));
      if (v !== null && v.length <= 100000) values[name] = v;
    }
    preferences[id] = values;
  }
  return {
    ...b,
    browser: { provider: chatStorage.getItem(providerKey(user)), stories: preferences },
  } as Json;
}
export function restoreBrowserPreferences(backup: Backup, result: Json, user: string) {
  const browser = record(backup.browser),
    mapping = record(result),
    storyMap = record(mapping["stories"]),
    personaMap = record(mapping["personas"]);
  const provider = browser["provider"];
  if (
    typeof provider === "string" &&
    ["auto", "gemini", "groq", "openrouter", "kimi", "openai"].includes(provider) &&
    chatStorage.getItem(providerKey(user)) === null
  )
    chatStorage.setItem(providerKey(user), provider);
  for (const [old, newId] of Object.entries(storyMap)) {
    if (!isUuid(newId)) continue;
    const values = record(record(browser["stories"])[old]);
    for (const [name, key] of Object.entries(keys)) {
      let v = values[name];
      if (name === "persona" && v !== "none") v = typeof v === "string" ? personaMap[v] : null;
      if (name === "persona" && v !== "none" && !isUuid(v)) continue;
      if (
        typeof v === "string" &&
        v.length <= 100000 &&
        chatStorage.getItem(key(user, newId)) === null
      )
        chatStorage.setItem(key(user, newId), v);
    }
  }
}
export function downloadAccountBackup(backup: Json) {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "hysto-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return blob.size;
}
