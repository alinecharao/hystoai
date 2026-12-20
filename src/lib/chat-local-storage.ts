import type { DraftStorage } from "@/lib/chat-drafts";
import { isUuid } from "@/lib/chat-validation";

/** Keep the session usable even when obtaining localStorage itself throws. */
export function resilientStorage(getStorage: () => DraftStorage): DraftStorage {
  const fallback = new Map<string, string | null>();
  return {
    getItem(key) {
      if (fallback.has(key)) return fallback.get(key) ?? null;
      try {
        return getStorage().getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        getStorage().setItem(key, value);
        fallback.delete(key);
      } catch {
        fallback.set(key, value);
      }
    },
    removeItem(key) {
      try {
        getStorage().removeItem(key);
        fallback.delete(key);
      } catch {
        fallback.set(key, null);
      }
    },
  };
}
export const chatStorage = resilientStorage(() => window.localStorage);
export const providerKey = (userId: string) => `hysto-provider-v2:${encodeURIComponent(userId)}`;
export const personaKey = (userId: string, conversationId: string) =>
  `hysto-persona-v2:${encodeURIComponent(userId)}:${encodeURIComponent(conversationId)}`;
export const thoughtsKey = (userId: string, conversationId: string) =>
  `hysto-thoughts-v1:${encodeURIComponent(userId)}:${encodeURIComponent(conversationId)}`;
export const pendingKey = (userId: string, conversationId: string) =>
  `hysto-pending-turn-v1:${encodeURIComponent(userId)}:${encodeURIComponent(conversationId)}`;
export type PendingTurn = { id: string; text: string };
export function readPendingTurn(
  storage: DraftStorage,
  userId: string,
  conversationId: string,
): PendingTurn | null {
  try {
    const input: unknown = JSON.parse(
      storage.getItem(pendingKey(userId, conversationId)) ?? "null",
    );
    if (!input || typeof input !== "object") return null;
    const value = input as Record<string, unknown>;
    if (
      !isUuid(value["id"]) ||
      typeof value["text"] !== "string" ||
      !value["text"].trim() ||
      value["text"].length > 50000
    )
      return null;
    return { id: value["id"], text: value["text"] };
  } catch {
    return null;
  }
}
export function savePendingTurn(
  storage: DraftStorage,
  userId: string,
  conversationId: string,
  turn: PendingTurn,
) {
  storage.setItem(pendingKey(userId, conversationId), JSON.stringify(turn));
}
export function clearPendingTurn(
  storage: DraftStorage,
  userId: string,
  conversationId: string,
  id: string,
) {
  if (readPendingTurn(storage, userId, conversationId)?.id === id)
    storage.removeItem(pendingKey(userId, conversationId));
}
