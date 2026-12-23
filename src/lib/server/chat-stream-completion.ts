import type { UIMessageChunk } from "ai";

/**
 * SDK finish chunks may arrive before the server's persistence callback.
 * Only acknowledge success after the source has fully closed and a reply
 * has been saved. The SDK intentionally swallows callback exceptions.
 */
export function confirmPersistedChatStream(
  stream: ReadableStream<UIMessageChunk>,
  outcome: () => { saved: boolean; error?: string; notice?: string },
): ReadableStream<UIMessageChunk> {
  let finish: UIMessageChunk | undefined;
  let failed = false;
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        if (chunk.type === "finish") {
          finish = chunk;
          return;
        }
        if (chunk.type === "error" || chunk.type === "abort") failed = true;
        controller.enqueue(chunk);
      },
      flush(controller) {
        if (failed) return;
        const result = outcome();
        if (result.saved && finish) {
          if (result.notice)
            controller.enqueue({ type: "data-chat-notice", data: result.notice, transient: true });
          controller.enqueue(finish);
        } else
          controller.enqueue({
            type: "error",
            errorText:
              result.error ?? "A resposta não foi concluída ou salva. Sua mensagem foi preservada.",
          });
      },
    }),
  );
}
