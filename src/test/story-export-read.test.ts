import { describe, expect, it, vi } from "vitest";
import { readStoryExport } from "@/lib/story-export";
const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
describe("export reads", () => {
  it("pages all alternatives and omits a checkpoint tied to a deleted message", async () => {
    const reads: { table: string; range: number[]; scope: string }[] = [];
    const versions = Array.from({ length: 1001 }, (_, id) => ({
      id: String(id),
      assistant_message_id: "assistant",
      content: "alt",
      is_selected: false,
    }));
    from.mockImplementation((table: string) => {
      let scope = "";
      const query = {
        select: () => query,
        eq: (key: string, value: string) => {
          if (key === "story_id") scope = value;
          return query;
        },
        lte: () => query,
        in: () => query,
        order: () => query,
        single: async () => ({ data: { id: "story", title: "Story" }, error: null }),
        maybeSingle: async () => ({
          data: { last_processed_message_id: "deleted", summary: "old" },
          error: null,
        }),
        range: async (start: number, end: number) => {
          reads.push({ table, scope, range: [start, end] });
          return {
            data:
              table === "messages"
                ? [{ id: "assistant", role: "assistant" }]
                : versions.slice(start, end + 1),
            error: null,
          };
        },
        then: (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null }),
      };
      return query;
    });
    const result = await readStoryExport("user", { id: "character", name: "Luna" }, "story");
    expect(result.assistant_versions).toHaveLength(1001);
    expect(result.memory_checkpoint).toBeNull();
    expect(
      reads.filter((r) => r.table === "assistant_response_versions").map((r) => r.range),
    ).toEqual([
      [0, 399],
      [400, 799],
      [800, 1199],
    ]);
    expect(reads.every((r) => r.scope === "story")).toBe(true);
  });
});
