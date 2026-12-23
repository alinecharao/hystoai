import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChatHandlers } from "@/lib/server/chat-handlers";

const state = vi.hoisted(() => ({
  database: null as unknown,
  stream: null as unknown,
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: () => state.database }));
vi.mock("@ai-sdk/openai", () => ({ createOpenAI: () => ({ chat: () => ({}) }) }));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: vi.fn(),
  streamText: (options: unknown) => {
    state.stream = options;
    return {
      toUIMessageStream: () =>
        new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "finish", finishReason: "stop" });
            controller.close();
          },
        }),
    };
  },
}));

const userId = "00000000-0000-4000-8000-000000000001";
const characterId = "00000000-0000-4000-8000-000000000002";
const storyId = "00000000-0000-4000-8000-000000000003";
const messageId = "00000000-0000-4000-8000-000000000004";
const replyId = "00000000-0000-4000-8000-000000000005";
const clientMessageId = "00000000-0000-4000-8000-000000000006";
const text = "Uma fala fictícia";
const turn = { id: messageId, role: "user", content: text, reply_to_message_id: null };
const reply = {
  id: replyId,
  role: "assistant",
  content: "Uma resposta fictícia",
  reply_to_message_id: messageId,
};

function mockDatabase(
  history: object[] = [],
  storyCharacter = characterId,
  archived = false,
  legacy = true,
  quota = true,
) {
  const reads: { table: string; filters: Record<string, unknown>; selection: string }[] = [];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const inserts: object[] = [];
  const database = {
    auth: { getClaims: async () => ({ data: { claims: { sub: userId } }, error: null }) },
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: name === "reserve_ai_request" ? quota : "claim-token", error: null };
    },
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let selection = "";
      let single = false;
      const query = {
        insert(value: object) {
          inserts.push(value);
          return query;
        },
        single() {
          single = true;
          return query;
        },
        select(value: string) {
          selection = value;
          return query;
        },
        eq(column: string, value: unknown) {
          filters[column] = value;
          return query;
        },
        order() {
          return query;
        },
        limit() {
          return query;
        },
        in() {
          return query;
        },
        maybeSingle() {
          single = true;
          return query;
        },
        then(resolve: (value: unknown) => unknown) {
          reads.push({ table, filters: { ...filters }, selection });
          const rows =
            table === "stories"
              ? [
                  {
                    id: storyId,
                    character_id: storyCharacter,
                    is_legacy: legacy,
                    archived_at: archived ? "2026-01-01" : null,
                  },
                ]
              : table === "characters"
                ? [
                    {
                      id: characterId,
                      name: "Flora",
                      user_id: userId,
                      opening_scene: "Abertura fictícia",
                      background: "Cenário fictício",
                    },
                  ]
                : table === "messages"
                  ? history
                  : [];
          const matching = filters["id"]
            ? rows.filter((row) => "id" in row && row.id === filters["id"])
            : rows;
          return resolve({ data: single ? (matching[0] ?? null) : matching, error: null });
        },
      };
      return query;
    },
  };
  state.database = database;
  state.stream = null;
  return { reads, calls, inserts };
}

const post = (
  mode: "legacy" | "story",
  override: Record<string, unknown> = {},
  authorized = true,
) =>
  createChatHandlers(mode).POST({
    request: new Request("http://localhost/chat", {
      method: "POST",
      headers: authorized
        ? { Authorization: "Bearer synthetic", "Content-Type": "application/json" }
        : {},
      body: JSON.stringify({
        characterId,
        storyId,
        clientMessageId,
        text,
        provider: "openai",
        ...override,
      }),
    }),
  });

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://fake.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fake");
  vi.stubEnv("OPENAI_API_KEY", "synthetic-key");
  vi.stubEnv("HYSTO_ATOMIC_APPEND", "true");
  vi.stubEnv("HYSTO_ENABLE_CHAT_RECOVERY", "true");
  vi.stubEnv("HYSTO_RESPONSE_VERSIONS", "true");
});

afterEach(() => vi.unstubAllEnvs());

describe("Shared chat handlers preserve the two access modes", () => {
  it("rejects disabled modes before accessing the database", async () => {
    const { reads, calls } = mockDatabase();
    vi.stubEnv("HYSTO_MULTI_STORIES", "true");
    expect((await post("legacy")).status).toBe(409);
    vi.stubEnv("HYSTO_MULTI_STORIES", "false");
    expect((await post("story")).status).toBe(404);
    expect(reads).toEqual([]);
    expect(calls).toEqual([]);
    expect(
      await createChatHandlers("story")
        .GET()
        .then((r) => r.json()),
    ).toEqual({ responseVersions: false, recovery: false });
  });

  it("blocks independent stories on the legacy endpoint", async () => {
    vi.stubEnv("HYSTO_MULTI_STORIES", "false");
    const { calls } = mockDatabase([], characterId, false, false);
    expect((await post("legacy")).status).toBe(409);
    expect(calls).toEqual([]);
  });

  it("checks story identity and archived state before appending", async () => {
    vi.stubEnv("HYSTO_MULTI_STORIES", "true");
    expect((await post("story", { storyId: "" })).status).toBe(400);
    const mismatch = mockDatabase([], messageId);
    expect((await post("story")).status).toBe(404);
    expect(mismatch.calls).toEqual([]);
    const archived = mockDatabase([], characterId, true);
    expect((await post("story")).status).toBe(404);
    expect(archived.calls).toEqual([]);
  });

  for (const mode of ["legacy", "story"] as const) {
    const multi = mode === "story";
    it(`${mode}: scopes the history and uses the matching RPCs and narrative rules`, async () => {
      vi.stubEnv("HYSTO_MULTI_STORIES", String(multi));
      const { reads, calls } = mockDatabase();
      expect((await post(mode, {}, false)).status).toBe(401);
      expect((await post(mode)).status).toBe(200);
      const history = reads.find(
        (r) => r.table === "messages" && r.selection === "id, role, content, reply_to_message_id",
      );
      expect(history?.filters).toEqual({
        character_id: characterId,
        user_id: userId,
        story_id: storyId,
      });
      const memory = reads.find(
        (r) => r.table === (multi ? "story_memory_checkpoints" : "story_memories"),
      );
      expect(memory?.filters).toEqual({
        character_id: characterId,
        user_id: userId,
        story_id: storyId,
      });
      expect(calls.map((call) => call.name)).toEqual(
        multi
          ? ["reserve_ai_request", "append_story_user_message", "claim_story_generation"]
          : ["reserve_ai_request", "append_chat_user_message", "claim_chat_generation"],
      );
      expect(calls[1]?.args).toMatchObject(
        multi ? { p_story_id: storyId } : { p_character_id: characterId },
      );
      await (state.stream as { onAbort: () => Promise<void> }).onAbort();
      expect(calls.at(-1)?.name).toBe("release_chat_generation");
      const prompt = (state.stream as { system: string }).system;
      expect(prompt).toContain(multi ? "CONTINUAÇÃO, NÃO REESCRITA:" : "CONTINUAÇÃO FIEL:");
      expect(prompt).not.toContain(multi ? "CONTINUAÇÃO FIEL:" : "CONTINUAÇÃO, NÃO REESCRITA:");
    });

    it(`${mode}: strips thoughts from model input but saves the exact original, including recovery and regeneration`, async () => {
      vi.stubEnv("HYSTO_MULTI_STORIES", String(multi));
      const raw =
        '"Wow, estou honrada pelo novo título."\n[pensamento]Quero sair daqui o mais rápido possível.[/pensamento]';
      const old = { ...turn, content: '"Olá." [pensamento]SEGREDO_ANTERIOR[/pensamento]' };
      const { calls } = mockDatabase([reply, old]);
      expect((await post(mode, { text: raw })).status).toBe(200);
      expect(calls.find((call) => call.name.includes("append"))?.args["p_content"]).toBe(raw);
      const payload = () => JSON.stringify(state.stream);
      expect(payload()).toContain("honrada pelo novo título");
      expect(payload()).toContain("Olá.");
      expect(payload()).not.toContain("Quero sair daqui");
      expect(payload()).not.toContain("SEGREDO_ANTERIOR");
      mockDatabase([{ ...turn, content: raw }]);
      expect((await post(mode, { text: raw, retryMessageId: messageId })).status).toBe(200);
      expect(payload()).not.toContain("Quero sair daqui");
      mockDatabase([reply, { ...turn, content: raw }]);
      expect((await post(mode, { text: raw, regenerateMessageId: replyId })).status).toBe(200);
      expect(payload()).not.toContain("Quero sair daqui");
      expect(payload()).toContain("honrada pelo novo título");
    });

    it(`${mode}: recovery and regeneration retain the corresponding claim RPC`, async () => {
      vi.stubEnv("HYSTO_MULTI_STORIES", String(multi));
      const pending = mockDatabase([turn]);
      expect((await post(mode, { retryMessageId: messageId })).status).toBe(200);
      expect(pending.calls.map((call) => call.name)).toEqual([
        "reserve_ai_request",
        multi ? "claim_story_generation" : "claim_chat_generation",
      ]);
      const alternative = mockDatabase([reply, turn]);
      expect((await post(mode, { regenerateMessageId: replyId })).status).toBe(200);
      expect(alternative.calls.map((call) => call.name)).toEqual([
        "reserve_ai_request",
        multi ? "claim_story_regeneration" : "claim_assistant_regeneration",
      ]);
      expect((state.stream as { messages: { content: string }[] }).messages[0]?.content).toBe(
        "Abertura fictícia",
      );
    });
  }
});

it("rejects over-limit accounts before appending or calling a model", async () => {
  vi.stubEnv("HYSTO_MULTI_STORIES", "false");
  const { calls } = mockDatabase([], characterId, false, true, false);
  expect((await post("legacy")).status).toBe(429);
  expect(calls.map((c) => c.name)).toEqual(["reserve_ai_request"]);
  expect(state.stream).toBeNull();
});

it("continues without forced developments and suppresses thoughts for explicit absence", async () => {
  vi.stubEnv("HYSTO_MULTI_STORIES", "true");
  mockDatabase([
    { ...reply, content: "A conversa prosseguiu." },
    { ...turn, content: "Flora saiu do quarto." },
  ]);
  expect((await post("story", { text: "[[cmd:continue]]", thoughts: true })).status).toBe(200);
  const generation = state.stream as { system: string; messages: { content: string }[] };
  expect(generation.system).toContain("AUSÊNCIA EXPLÍCITA CONFIRMADA");
  expect(generation.system).toContain("PENSAMENTOS DESATIVADOS");
  expect(generation.messages.at(-1)?.content).toContain("Não repita a última resposta");
});

describe("Completion and formatting guard before persistence", () => {
  for (const mode of ["legacy", "story"] as const) {
    const multi = mode === "story";
    it(`${mode}: does not save a truncated answer or replacement and releases the claim`, async () => {
      vi.stubEnv("HYSTO_MULTI_STORIES", String(multi));
      const db = mockDatabase();
      expect((await post(mode)).status).toBe(200);
      const finish = (
        state.stream as {
          onFinish: (event: { text: string; finishReason: string }) => Promise<void>;
        }
      ).onFinish;
      await finish({
        text: '"Não é uma má ideia. Espalhar o rebanho dificulta o trabalho de qualquer agente que',
        finishReason: "length",
      });
      expect(db.inserts).toEqual([]);
      expect(db.calls.at(-1)?.name).toBe("release_chat_generation");
      const alternative = mockDatabase([reply, turn]);
      expect((await post(mode, { regenerateMessageId: replyId })).status).toBe(200);
      await (state.stream as { onFinish: typeof finish }).onFinish({
        text: '"A resposta acabou antes de',
        finishReason: "stop",
      });
      expect(alternative.calls.some((c) => c.name.includes("finish_"))).toBe(false);
      expect(alternative.calls.at(-1)?.name).toBe("release_assistant_regeneration");
    });

    it(`${mode}: rejects ambiguous dangling formatting but permits a complete thought block`, async () => {
      vi.stubEnv("HYSTO_MULTI_STORIES", String(multi));
      const db = mockDatabase([reply, turn]);
      expect((await post(mode, { regenerateMessageId: replyId, thoughts: true })).status).toBe(200);
      await (
        state.stream as {
          onFinish: (event: { text: string; finishReason: string }) => Promise<void>;
        }
      ).onFinish({
        text: '*Ele ponderou.*\n\nDispersar o grupo reduz o risco.*\n\n"Boa ideia."',
        finishReason: "stop",
      });
      expect(db.calls.some((c) => c.name.includes("finish_"))).toBe(false);
      const valid = mockDatabase([reply, turn]);
      expect((await post(mode, { regenerateMessageId: replyId, thoughts: true })).status).toBe(200);
      await (
        state.stream as {
          onFinish: (event: { text: string; finishReason: string }) => Promise<void>;
        }
      ).onFinish({
        text: '*Ele ponderou.*\n\n*[pensamento]Dispersar o grupo reduz o risco.[/pensamento]*\n\n"Boa ideia."',
        finishReason: "stop",
      });
      expect(valid.calls.find((c) => c.name.includes("finish_"))?.args["p_content"]).toContain(
        "[pensamento]Dispersar o grupo reduz o risco.[/pensamento]",
      );
    });
  }
});
