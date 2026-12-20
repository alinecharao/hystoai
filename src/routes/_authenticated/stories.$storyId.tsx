import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { characterQuery } from "@/lib/characters";
import { storyQuery, storyMessagesQuery } from "@/lib/stories";
import { chatPageHead } from "@/lib/chat-page-head";
import { ChatWindow } from "@/components/chat-window";

export const Route = createFileRoute("/_authenticated/stories/$storyId")({
  head: chatPageHead,
  loader: async ({ context, params }) => {
    if (import.meta.env["VITE_HYSTO_MULTI_STORIES"] !== "true")
      throw redirect({ to: "/dashboard" });
    // Reload metadata on each route visit: an archived story must not
    // remain reachable through a previously cached direct link.
    const story = await context.queryClient.fetchQuery(storyQuery(context.user.id, params.storyId));
    if (story.archived_at) {
      throw redirect({ to: "/library/$characterId", params: { characterId: story.character_id } });
    }
    await Promise.all([
      context.queryClient.ensureQueryData(characterQuery(story.character_id, context.user.id)),
      context.queryClient.fetchQuery(storyMessagesQuery(context.user.id, story.id)),
    ]);
  },
  component: ChatPage,
});

function ChatPage() {
  const { storyId } = Route.useParams();
  const { user } = Route.useRouteContext();
  const { data: story } = useSuspenseQuery(storyQuery(user.id, storyId));
  const { data: character } = useSuspenseQuery(characterQuery(story.character_id, user.id));
  const { data: stored } = useSuspenseQuery(storyMessagesQuery(user.id, story.id));
  return (
    <ChatWindow
      key={user.id + ":" + story.id}
      character={character}
      story={story}
      stored={stored}
      user={user}
    />
  );
}
