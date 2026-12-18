import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { parseChatDeletion } from "@/lib/chat-validation";
import { createChatHandlers } from "@/lib/server/chat-handlers";

const json = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      ...createChatHandlers("legacy"),
      DELETE: async ({ request }) => {
        if (process.env["HYSTO_MULTI_STORIES"] === "true") return json(409, "Atualize o aplicativo para acessar sua história pelo novo endereço.");
        const url = process.env["SUPABASE_URL"]!;
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
        const token = request.headers.get("authorization")?.replace("Bearer ", "");
        if (!token) return json(401, "Não autenticado.");

        const authClient = createClient<Database>(url, key, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });

        const { data: claims, error: authErr } = await authClient.auth.getClaims(token);
        if (authErr || !claims?.claims?.sub) return json(401, "Sessão inválida.");
        const userId = claims.claims.sub;

        const rawDeleteBody: unknown = await request.json().catch(() => null);
        const deletion = parseChatDeletion(rawDeleteBody);
        if (!deletion) {
          return json(400, "Exclusão inválida. Informe um ID exato de mensagem ou confirme a exclusão de toda a conversa.");
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (deletion.type === "conversation") {
          const { error } = await supabaseAdmin
            .from("messages")
            .delete()
            .eq("character_id", deletion.characterId)
            .eq("user_id", userId);

          if (error) return json(500, error.message);
          return new Response(JSON.stringify({ ok: true }), {
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          });
        }

        if (deletion.type === "message") {
          const { data: deleted, error: deleteError } = await supabaseAdmin
            .from("messages")
            .delete()
            .eq("id", deletion.messageId)
            .eq("character_id", deletion.characterId)
            .eq("user_id", userId)
            .select("id");
          if (deleteError) return json(500, deleteError.message);
          if (!deleted?.length) return json(404, "Resposta não encontrada ou já excluída.");
          return new Response(JSON.stringify({ ok: true, id: deletion.messageId }), {
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          });
        }

        // Never infer which message to delete from its role or position.
        // Only an explicit persisted messageId (or explicit all) is accepted.
        return json(400, "Informe o ID exato da mensagem para excluir.");
      },
    },
  },
});
