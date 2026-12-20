import { afterEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/api/story-memory";
const state = vi.hoisted(() => ({ db: null as unknown, generate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => state.db }));
vi.mock("@ai-sdk/openai", () => ({ createOpenAI: () => ({ chat: () => ({}) }) }));
vi.mock("ai", () => ({ generateText: state.generate }));
const user = "11111111-1111-4111-8111-111111111111";
const character = "33333333-3333-4333-8333-333333333333";
const story = "55555555-5555-4555-8555-555555555555";
const assistant = "77777777-7777-4777-8777-777777777777";
const userTurn = "88888888-8888-4888-8888-888888888888";
const version = "99999999-9999-4999-8999-999999999999";
const post = (body: unknown) =>
  (
    Route as unknown as {
      options: {
        server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } };
      };
    }
  ).options.server.handlers.POST({
    request: new Request("http://localhost/api/story-memory", {
      method: "POST",
      headers: { Authorization: "Bearer fake", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
function mockDb(owned = true, legacy = false) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const filtersSeen: Record<string, unknown>[] = [];
  const rows = [
    { id: assistant, role: "assistant", content: "original descartado" },
    { id: userTurn, role: "user", content: "fala" },
  ];
  state.db = {
    auth: { getClaims: async () => ({ data: { claims: { sub: user } }, error: null }) },
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: true, error: null };
    },
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let single = false;
      const q = {
        select: () => q,
        eq: (key: string, value: unknown) => {
          filters[key] = value;
          return q;
        },
        is: () => q,
        order: () => q,
        limit: () => q,
        in: () => q,
        maybeSingle: () => {
          single = true;
          return q;
        },
        then(resolve: (value: unknown) => void) {
          filtersSeen.push({ table, ...filters });
          const result =
            table === "stories"
              ? owned
                ? [{ id: legacy ? character : story, is_legacy: legacy, archived_at: null }]
                : []
              : table === "messages"
                ? rows
                : table === "assistant_response_versions"
                  ? [{ id: version, assistant_message_id: assistant, content: "versão escolhida" }]
                  : [];
          resolve({ data: single ? (result[0] ?? null) : result, error: null });
        },
      };
      return q;
    },
  };
  return { calls, filtersSeen };
}
afterEach(() => {
  vi.unstubAllEnvs();
  state.generate.mockReset();
});
describe("independent manual summary", () => {
  it("rejects missing story or foreign ownership before calling the model", async () => {
    vi.stubEnv("HYSTO_MULTI_STORIES", "true");
    vi.stubEnv("SUPABASE_URL", "http://fake");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fake");
    const { calls } = mockDb(false);
    expect((await post({ characterId: character })).status).toBe(409);
    expect((await post({ characterId: character, storyId: story })).status).toBe(404);
    expect(calls).toHaveLength(0);
    expect(state.generate).not.toHaveBeenCalled();
  });
  it("summarizes the selected alternative and submits the scoped snapshot IDs", async () => {
    vi.stubEnv("HYSTO_MULTI_STORIES", "true");
    vi.stubEnv("SUPABASE_URL", "http://fake");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fake");
    vi.stubEnv("GEMINI_API_KEY", "fake");
    const { calls, filtersSeen } = mockDb();
    state.generate.mockResolvedValue({
      text: JSON.stringify({ summary: "resumo", scene: "cena", known_facts: "fatos" }),
    });
    expect((await post({ characterId: character, storyId: story })).status).toBe(200);
    expect(state.generate.mock.calls[0]?.[0].prompt).toContain("versão escolhida");
    expect(state.generate.mock.calls[0]?.[0].prompt).not.toContain("original descartado");
    expect(calls[1]).toMatchObject({
      name: "commit_story_memory_from_snapshot",
      args: { p_story_id: story, p_message_ids: [assistant, userTurn], p_version_ids: [version] },
    });
    expect(
      filtersSeen
        .filter((f) => f["table"] !== "stories")
        .every((f) => f["story_id"] === story && f["user_id"] === user),
    ).toBe(true);
  });
});

it("uses the version-aware legacy RPC with the same isolated snapshot", async () => {
  vi.stubEnv("HYSTO_MULTI_STORIES", "false");
  vi.stubEnv("SUPABASE_URL", "http://fake");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fake");
  vi.stubEnv("GEMINI_API_KEY", "fake");
  const { calls } = mockDb(true, true);
  state.generate.mockResolvedValue({
    text: JSON.stringify({ summary: "resumo", scene: "cena", known_facts: "fatos" }),
  });
  expect((await post({ characterId: character })).status).toBe(200);
  expect(state.generate.mock.calls[0]?.[0].prompt).toContain("versão escolhida");
  expect(calls[1]).toMatchObject({
    name: "commit_legacy_memory_from_snapshot",
    args: { p_story_id: character, p_message_ids: [assistant, userTurn], p_version_ids: [version] },
  });
});
