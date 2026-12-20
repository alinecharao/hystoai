import { afterEach, describe, expect, it } from "vitest";
import {
  includeBrowserPreferences,
  parseAccountBackup,
  restoreBrowserPreferences,
} from "@/lib/account-backup";
import { chatStorage, personaKey, providerKey, savePendingTurn } from "@/lib/chat-local-storage";
import { draftKey } from "@/lib/chat-drafts";
const old = "11111111-1111-4111-8111-111111111111",
  next = "22222222-2222-4222-8222-222222222222";
const char = "33333333-3333-4333-8333-333333333333",
  persona = "44444444-4444-4444-8444-444444444444",
  cloned = "55555555-5555-4555-8555-555555555555";
const input = {
  schema: "hysto-account-text-v1",
  characters: [],
  personas: [],
  stories: [
    {
      story: { id: old, is_legacy: true },
      character: { id: char },
      messages: [],
      assistant_versions: [],
      curated_notes: [],
    },
  ],
};
afterEach(() => window.localStorage.clear());
describe("account backups", () => {
  it("rejects malformed or oversized manifests", () => {
    expect(() => parseAccountBackup(null)).toThrow();
    expect(() => parseAccountBackup({ ...input, characters: Array(501).fill({}) })).toThrow();
    expect(() => parseAccountBackup({ ...input, stories: [{}] })).toThrow();
  });
  it("exports only scoped browser preferences, remaps personas and preserves existing settings", () => {
    chatStorage.setItem(draftKey("a", char), "local draft");
    chatStorage.setItem(draftKey("other", char), "foreign draft");
    chatStorage.setItem(personaKey("a", char), persona);
    chatStorage.setItem(providerKey("a"), "gemini");
    chatStorage.setItem(providerKey("b"), "groq");
    savePendingTurn(chatStorage, "a", char, { id: old, text: "uncertain pending" });
    const b = parseAccountBackup(includeBrowserPreferences(input, "a"));
    expect(JSON.stringify(b)).not.toContain("foreign draft");
    expect(JSON.stringify(b)).not.toContain("uncertain pending");
    restoreBrowserPreferences(
      b,
      { stories: { [old]: next }, personas: { [persona]: cloned } },
      "b",
    );
    expect(chatStorage.getItem(draftKey("b", next))).toBe("local draft");
    expect(chatStorage.getItem(personaKey("b", next))).toBe(cloned);
    expect(chatStorage.getItem(providerKey("b"))).toBe("groq");
  });
});
