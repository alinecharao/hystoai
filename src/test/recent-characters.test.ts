import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { recentCharactersQuery } from "@/lib/recent-characters";
import { scopeStory } from "@/lib/chat-story-scope";
import { characterImage } from "@/lib/character-portraits";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

describe("Shared conversation helpers", () => {
  it("deduplicates concurrent catalog and rail reads, without sharing accounts", async () => {
    const requests: Record<string, string>[] = [];
    from.mockImplementation(() => {
      const params: Record<string, string> = {};
      const query = {
        select: () => query,
        eq: (key: string, value: string) => { params[key] = value; return query; },
        order: () => query,
        limit: () => query,
        maybeSingle: async () => {
          requests.push({ ...params });
          return { data: { created_at: "2026-01-01" }, error: null };
        },
      };
      return query;
    });
    const client = new QueryClient();
    const catalog = recentCharactersQuery("user-a", ["b", "a"]);
    const rail = recentCharactersQuery("user-a", ["a", "b", "a"]);
    expect(catalog.queryKey).toEqual(rail.queryKey);
    const [a, b] = await Promise.all([client.fetchQuery(catalog), client.fetchQuery(rail)]);
    expect(a).toEqual(b);
    expect(requests).toHaveLength(2);
    await client.fetchQuery(recentCharactersQuery("user-b", ["a", "b"]));
    expect(requests).toHaveLength(4);
    expect(requests.slice(2).every((r) => r["user_id"] === "user-b")).toBe(true);
    client.clear();
  });

  it("adds a story filter only for story-specific queries", () => {
    const query = { eq: vi.fn().mockReturnThis() };
    expect(scopeStory(query, undefined)).toBe(query);
    expect(query.eq).not.toHaveBeenCalled();
    expect(scopeStory(query, "story-a")).toBe(query);
    expect(query.eq).toHaveBeenCalledWith("story_id", "story-a");
  });

  it("prefers the supplied portrait and preserves the existing preset fallback", () => {
    expect(characterImage({ name: "Luna Corvo", image_url: "custom.jpg" })).toBe("custom.jpg");
    expect(characterImage({ name: "Luna Corvo", image_url: null })).toContain("luna-portrait");
    expect(characterImage({ name: "Unknown", image_url: null })).toBe("");
  });
});
