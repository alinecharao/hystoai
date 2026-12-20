import { renderErrorPage } from "./lib/error-page";
import { secureResponse, safeErrorMetadata } from "./lib/server/request-security";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};
let serverEntryPromise: Promise<ServerEntry> | undefined;
async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}
function errorResponse(request: Request) {
  return new URL(request.url).pathname.startsWith("/api/")
    ? new Response(JSON.stringify({ error: "Não foi possível concluir a solicitação." }), {
        status: 500,
        headers: { "content-type": "application/json" },
      })
    : new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
}
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      // Never pass framework-generated error details back to API clients.
      if (
        response.status >= 500 &&
        new URL(request.url).pathname.startsWith("/api/") &&
        (response.status === 500 ||
          !response.headers.get("content-type")?.includes("application/json"))
      ) {
        return secureResponse(errorResponse(request), request);
      }
      if (
        response.status === 500 &&
        !new URL(request.url).pathname.startsWith("/api/") &&
        response.headers.get("content-type")?.includes("application/json")
      )
        return secureResponse(errorResponse(request), request);
      return secureResponse(response, request);
    } catch (error) {
      console.error("hysto_server_error", safeErrorMetadata(error));
      return secureResponse(errorResponse(request), request);
    }
  },
};
