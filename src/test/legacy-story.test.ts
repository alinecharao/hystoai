import { describe, expect, it, vi } from "vitest";
import { resolveLegacyStory, scopeConversation } from "@/lib/legacy-story";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

function database(data: unknown[], error: unknown = null) {
  const query = { select: vi.fn(), eq: vi.fn(), limit: vi.fn() };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.limit.mockResolvedValue({ data, error });
  const db = { from: vi.fn(() => query) } as unknown as SupabaseClient<Database>;
  return { db, query };
}
describe("legacy story isolation", () => {
  it("requires both owner and character and returns only the active legacy story", async () => {
    const { db, query } = database([{ id: "a", is_legacy: true, archived_at: null }]);
    expect(await resolveLegacyStory(db, "u", "c")).toBe("a");
    expect(query.eq.mock.calls).toEqual([
      ["user_id", "u"],
      ["character_id", "c"],
    ]);
  });
  it("rejects mixed, independent, archived and unavailable stories", async () => {
    for (const rows of [
      [{ id: "a", is_legacy: false, archived_at: null }],
      [{ id: "a", is_legacy: true, archived_at: "yesterday" }],
      [
        { id: "a", is_legacy: true },
        { id: "b", is_legacy: false },
      ],
    ])
      await expect(resolveLegacyStory(database(rows).db, "u", "c")).rejects.toThrow();
    await expect(
      resolveLegacyStory(database([], new Error("offline")).db, "u", "c"),
    ).rejects.toThrow();
    expect(await resolveLegacyStory(database([]).db, "u", "c")).toBeNull();
  });
  it("never drops the story scope for a new conversation", () => {
    const query = { eq: vi.fn(), is: vi.fn() };
    scopeConversation(query, null);
    scopeConversation(query, "a");
    expect(query.is).toHaveBeenCalledWith("story_id", null);
    expect(query.eq).toHaveBeenCalledWith("story_id", "a");
  });
});
