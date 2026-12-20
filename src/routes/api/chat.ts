import { bearerToken, readBoundedJson } from "@/lib/server/request-security";
import { resolveLegacyStory } from "@/lib/legacy-story";
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { parseChatDeletion } from "@/lib/chat-validation";
import { createChatHandlers } from "@/lib/server/chat-handlers";

const json = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      ...createChatHandlers("legacy"),
      DELETE: async ({ request }) => {
        if (process.env["HYSTO_MULTI_STORIES"] === "true")
          return json(409, "Atualize o aplicativo para acessar sua história pelo novo endereço.");
        const url = process.env["SUPABASE_URL"]!;
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
        const token = bearerToken(request);
        if (!token) return json(401, "Não autenticado.");
        if (!url || !key) return json(503, "Banco não configurado.");

        const authClient = createClient<Database>(url, key, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });

        const { data: claims, error: authErr } = await authClient.auth.getClaims(token);
        if (authErr || !claims?.claims?.sub) return json(401, "Sessão inválida.");
        const userId = claims.claims.sub;

        const parsed = await readBoundedJson(request, 16000);
        if (!parsed.ok) return json(parsed.status, parsed.error);
        const rawDeleteBody = parsed.value;
        const deletion = parseChatDeletion(rawDeleteBody);
        if (!deletion) {
          return json(
            400,
            "Exclusão inválida. Informe um ID exato de mensagem ou confirme a exclusão de toda a conversa.",
          );
        }

        let storyId: string | null;
        try {
          storyId = await resolveLegacyStory(authClient, userId, deletion.characterId);
        } catch {
          return json(409, "Acesse esta conversa pela biblioteca de histórias.");
        }
        if (!storyId && deletion.type === "message") return json(404, "Resposta não encontrada.");
        if (storyId) {
          const { data, error } =
            deletion.type === "conversation"
              ? await authClient.rpc("clear_story_messages", { p_story_id: storyId })
              : await authClient.rpc("delete_story_message", {
                  p_story_id: storyId,
                  p_message_id: deletion.messageId,
                });
          if (error) return json(500, "Não foi possível concluir a exclusão.");
          if (!data)
            return json(409, "Exclusão não disponível. Atualize a conversa e tente novamente.");
        }
        return new Response(
          JSON.stringify({
            ok: true,
            ...(deletion.type === "message" ? { id: deletion.messageId } : {}),
          }),
          {
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          },
        );
      },
    },
  },
});
