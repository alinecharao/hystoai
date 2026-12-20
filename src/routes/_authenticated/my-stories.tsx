import { createFileRoute, Link } from "@tanstack/react-router";
import { ChatRail } from "@/components/chat-rail";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/my-stories")({
  head: () => ({ meta: [{ title: "Minhas histórias — HystoAI" }] }),
  component: MyStories,
});

function MyStories() {
  const { user } = Route.useRouteContext();
  return (
    <main className="editorial-landscape min-h-full">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="editorial-heading text-3xl sm:text-5xl">Minhas histórias</h1>
          <Button asChild className="editorial-action">
            <Link to="/dashboard">
              <Plus /> Nova conversa
            </Link>
          </Button>
        </div>
        <ChatRail userId={user.id} editorial />
      </div>
    </main>
  );
}
