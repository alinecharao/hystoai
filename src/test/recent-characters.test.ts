import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { recentCharactersQuery } from "@/lib/recent-characters";
import { characterImage } from "@/lib/character-portraits";
const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));

describe("Batched conversation activity", () => {
  it("deduplicates concurrent catalog and rail reads without sharing account caches", async () => {
    rpc.mockClear();
    rpc.mockImplementation((_name: string, args: { p_character_ids: string[] }) => ({
      abortSignal: async () => ({
        data: args.p_character_ids.map((id) => ({ character_id: id, updated_at: "2026-01-01" })),
        error: null,
      }),
    }));
    const client = new QueryClient();
    const ids = Array.from({ length: 100 }, (_, i) => String(i));
    const catalog = recentCharactersQuery("user-a", ids);
    const rail = recentCharactersQuery("user-a", [...ids].reverse());
    expect(catalog.queryKey).toEqual(rail.queryKey);
    const [a, b] = await Promise.all([client.fetchQuery(catalog), client.fetchQuery(rail)]);
    expect(a).toEqual(b);
    expect(a).toHaveLength(100);
    expect(rpc).toHaveBeenCalledTimes(1);
    await client.fetchQuery(recentCharactersQuery("user-b", ids));
    expect(rpc).toHaveBeenCalledTimes(2);
    client.clear();
  });
  it("chunks more than 200 characters without omissions", async () => {
    rpc.mockClear();
    const client = new QueryClient();
    const ids = Array.from({ length: 401 }, (_, i) => String(i));
    const result = await client.fetchQuery(recentCharactersQuery("user-a", ids));
    expect(result).toHaveLength(401);
    expect(rpc.mock.calls.map((c) => c[1].p_character_ids.length)).toEqual([200, 200, 1]);
    client.clear();
  });
  it("falls back only for missing migration, preserving owner scoped reads", async () => {
    rpc.mockImplementationOnce(() => ({
      abortSignal: async () => ({ data: null, error: { code: "PGRST202" } }),
    }));
    const filters: Record<string, string>[] = [];
    from.mockImplementation(() => {
      const values: Record<string, string> = {};
      const q = {
        select: () => q,
        eq: (key: string, value: string) => {
          values[key] = value;
          return q;
        },
        order: () => q,
        limit: () => q,
        abortSignal: () => q,
        maybeSingle: async () => {
          filters.push(values);
          return { data: { created_at: "2026-01-01" }, error: null };
        },
      };
      return q;
    });
    const client = new QueryClient();
    expect(await client.fetchQuery(recentCharactersQuery("user-a", ["x", "y"]))).toHaveLength(2);
    expect(filters.every((r) => r["user_id"] === "user-a")).toBe(true);
    client.clear();
    rpc.mockImplementationOnce(() => ({
      abortSignal: async () => ({ data: null, error: { code: "42501" } }),
    }));
    await expect(
      client.fetchQuery({ ...recentCharactersQuery("user-b", ["x"]), retry: false }),
    ).rejects.toMatchObject({ code: "42501" });
    expect(filters).toHaveLength(2);
    client.clear();
  });
  it("prefers the supplied portrait and preserves the existing preset fallback", () => {
    expect(characterImage({ name: "Luna Corvo", image_url: "custom.jpg" })).toBe("custom.jpg");
    expect(characterImage({ name: "Luna Corvo", image_url: null })).toContain("luna-portrait.webp");
    expect(characterImage({ name: "Unknown", image_url: null })).toBe("");
  });
});
