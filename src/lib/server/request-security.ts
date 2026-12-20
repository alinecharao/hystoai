/** Read a bounded JSON body without trusting Content-Length (including chunked requests). */
export type JsonRead =
  { ok: true; value: unknown } | { ok: false; status: 400 | 413 | 415; error: string };
export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header || header.length > 8192) return null;
  return /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(header)?.[1] ?? null;
}
export async function readBoundedJson(request: Request, maxBytes: number): Promise<JsonRead> {
  const fail = (status: 400 | 413 | 415, error: string): JsonRead => ({ ok: false, status, error });
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json"
  )
    return fail(415, "Formato de solicitação inválido.");
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes))
    return fail(413, "Solicitação muito grande.");
  if (!request.body) return fail(400, "Solicitação vazia.");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        return fail(413, "Solicitação muito grande.");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return fail(400, "Solicitação JSON inválida.");
  } finally {
    reader.releaseLock();
  }
}
export function secureResponse(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  // Preserve Lovable's authenticated preview iframe, but reject arbitrary embedders.
  const host = new URL(request.url).hostname;
  const preview =
    /(^|\.)(lovableproject(?:-dev)?\.com|lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host);
  const ancestors = preview
    ? "'self' https://lovable.dev https://*.lovable.dev https://gptengineer.app https://*.gptengineer.app"
    : "'none'";
  const existing = headers.get("Content-Security-Policy");
  const policy = `object-src 'none'; base-uri 'self'; frame-ancestors ${ancestors}`;
  headers.set("Content-Security-Policy", existing ? existing + ", " + policy : policy);
  if (!preview) headers.set("X-Frame-Options", "DENY");
  // All dynamic responses, including streaming and error responses, are private.
  headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
/** Only controlled, categorical metadata; never log upstream bodies, URLs or messages. */
export function safeErrorMetadata(error: unknown): { kind: string; status?: number } {
  const value = error && typeof error === "object" ? (error as Record<string, unknown>) : {};
  const status = value["status"] ?? value["statusCode"];
  return {
    kind: error instanceof Error ? "error" : "unknown",
    ...(typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599
      ? { status }
      : {}),
  };
}
