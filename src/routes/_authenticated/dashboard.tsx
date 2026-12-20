import { createFileRoute } from "@tanstack/react-router";
import { charactersQuery } from "@/lib/characters";
import { Catalog } from "@/components/character-catalog";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Histórias — Hysto" },
      { name: "description", content: "Acesse todas as suas histórias e personagens de IA." },
      { property: "og:title", content: "Histórias — Hysto" },
      {
        property: "og:description",
        content: "Acesse todas as suas histórias e personagens de IA.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(charactersQuery(context.user.id)),
  component: Catalog,
});
