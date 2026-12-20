import { describe, expect, it } from "vitest";
import {
  resilientStorage,
  providerKey,
  personaKey,
  thoughtsKey,
  savePendingTurn,
  readPendingTurn,
  clearPendingTurn,
} from "@/lib/chat-local-storage";
import { readDraft, saveDraft } from "@/lib/chat-drafts";

const id = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222";
describe("resilient account-specific chat state", () => {
  it("preserves draft and pending text in memory when storage access is blocked", () => {
    const s = resilientStorage(() => {
      throw new Error("blocked");
    });
    saveDraft(s, "u", "story", "a draft");
    savePendingTurn(s, "u", "story", { id, text: "submitted text" });
    expect(readDraft(s, "u", "story")).toBe("a draft");
    expect(readPendingTurn(s, "u", "story")).toEqual({ id, text: "submitted text" });
    expect(readPendingTurn(s, "v", "story")).toBeNull();
    expect(readPendingTurn(s, "u", "other")).toBeNull();
    clearPendingTurn(s, "u", "story", other);
    expect(readPendingTurn(s, "u", "story")?.id).toBe(id);
    clearPendingTurn(s, "u", "story", id);
    expect(readPendingTurn(s, "u", "story")).toBeNull();
  });
  it("isolates provider, persona and thoughts per account or story", () => {
    expect(providerKey("a")).not.toBe(providerKey("b"));
    expect(personaKey("a", "c")).not.toBe(personaKey("b", "c"));
    expect(thoughtsKey("a", "c")).not.toBe(thoughtsKey("a", "d"));
  });
});
