import { bearerToken, readBoundedJson } from "@/lib/server/request-security";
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

export const Route = createFileRoute("/api/story-chat")({
  server: {
    handlers: {
      ...createChatHandlers("story"),
      DELETE: async ({ request }) => {
        if (process.env["HYSTO_MULTI_STORIES"] !== "true")
          return json(404, "Histórias independentes desativadas.");
        const token = bearerToken(request);
        if (!token) return json(401, "Não autenticado.");
        const parsed = await readBoundedJson(request, 16000);
        if (!parsed.ok) return json(parsed.status, parsed.error);
        const raw = parsed.value;
        if (!raw || typeof raw !== "object" || Array.isArray(raw))
          return json(400, "Exclusão inválida.");
        const body = raw as Record<string, unknown>;
        const deletion = parseChatDeletion(raw),
          storyId = body["storyId"];
        if (
          !deletion ||
          typeof storyId !== "string" ||
          !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(storyId)
        )
          return json(400, "Identificadores de exclusão inválidos.");
        if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_PUBLISHABLE_KEY"])
          return json(503, "Banco não configurado.");
        const supabase = createClient<Database>(
          process.env["SUPABASE_URL"]!,
          process.env["SUPABASE_PUBLISHABLE_KEY"]!,
          {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false },
          },
        );
        const { data: claims, error: authError } = await supabase.auth.getClaims(token);
        if (authError || !claims?.claims?.sub) return json(401, "Sessão inválida.");
        const { data: story } = await supabase
          .from("stories")
          .select("character_id,is_legacy")
          .eq("id", storyId)
          .eq("user_id", claims.claims.sub)
          .maybeSingle();
        if (!story || story.character_id !== deletion.characterId)
          return json(404, "História não encontrada.");
        const result =
          deletion.type === "conversation"
            ? await supabase.rpc("clear_story_messages", { p_story_id: storyId })
            : deletion.type === "message"
              ? await supabase.rpc("delete_story_message", {
                  p_story_id: storyId,
                  p_message_id: deletion.messageId,
                })
              : null;
        if (!result) return json(400, "Exclusão inválida.");
        if (result.error) return json(503, "Falha ao excluir nesta história.");
        if (!result.data) return json(409, "A história está ocupada ou foi modificada.");
        return new Response(JSON.stringify({ ok: true }), {
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
