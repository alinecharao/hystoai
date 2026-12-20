import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { characterQuery, messagesQuery } from "@/lib/characters";
import { chatPageHead } from "@/lib/chat-page-head";
import { ChatWindow } from "@/components/chat-window";

export const Route = createFileRoute("/_authenticated/chat/$id")({
  head: chatPageHead,
  loader: async ({ context, params }) => {
    if (import.meta.env["VITE_HYSTO_MULTI_STORIES"] === "true")
      throw redirect({ to: "/library/$characterId", params: { characterId: params.id } });
    await Promise.all([
      context.queryClient.ensureQueryData(characterQuery(params.id, context.user.id)),
      context.queryClient.fetchQuery(messagesQuery(params.id, context.user.id)),
    ]);
  },
  component: ChatPage,
});

function ChatPage() {
  const { id } = Route.useParams();
  const { user } = Route.useRouteContext();
  const { data: character } = useSuspenseQuery(characterQuery(id, user.id));
  const { data: stored } = useSuspenseQuery(messagesQuery(id, user.id));
  return <ChatWindow key={user.id + ":" + id} character={character} stored={stored} user={user} />;
}
