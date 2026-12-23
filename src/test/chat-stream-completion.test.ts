import { describe, expect, it } from "vitest";
import type { UIMessageChunk } from "ai";
import { confirmPersistedChatStream } from "@/lib/server/chat-stream-completion";

async function collect(saved: boolean, chunks: UIMessageChunk[], error?: string, notice?: string) {
  const source = new ReadableStream<UIMessageChunk>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  const reader = confirmPersistedChatStream(source, () => ({
    saved,
    ...(error ? { error } : {}),
    ...(notice ? { notice } : {}),
  })).getReader();
  const result: UIMessageChunk[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return result;
    result.push(value);
  }
}
describe("Chat stream completion confirmation", () => {
  const finish = { type: "finish", finishReason: "stop" } as const;
  it("only sends successful finish after the reply has been persisted", async () => {
    expect(await collect(true, [finish])).toEqual([finish]);
    expect(await collect(false, [finish], "Resposta incompleta")).toEqual([
      { type: "error", errorText: "Resposta incompleta" },
    ]);
  });
  it("reports a nonblocking notice only after a limited response has been saved", async () => {
    expect(await collect(true, [finish], undefined, "Limite atingido")).toEqual([
      { type: "data-chat-notice", data: "Limite atingido", transient: true },
      finish,
    ]);
    expect(await collect(false, [finish], "Erro", "Limite atingido")).toEqual([
      { type: "error", errorText: "Erro" },
    ]);
  });
  it("does not override the provider's existing error or abort", async () => {
    const error = { type: "error", errorText: "Erro original" } as const;
    const abort = { type: "abort" } as const;
    expect(await collect(false, [error, finish])).toEqual([error]);
    expect(await collect(false, [abort])).toEqual([abort]);
  });
  it("reports missing finish even if a reply was saved", async () => {
    expect(await collect(true, [])).toEqual([
      {
        type: "error",
        errorText: "A resposta não foi concluída ou salva. Sua mensagem foi preservada.",
      },
    ]);
  });
});
