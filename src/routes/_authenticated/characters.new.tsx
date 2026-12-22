import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CharacterForm } from "@/components/CharacterForm";

export const Route = createFileRoute("/_authenticated/characters/new")({
  head: () => ({
    meta: [
      { title: "Novo personagem — Hysto" },
      { name: "description", content: "Crie um personagem de IA com personalidade própria." },
      { property: "og:title", content: "Novo personagem — Hysto" },
      {
        property: "og:description",
        content: "Crie um personagem de IA com personalidade própria.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewCharacter,
});

function NewCharacter() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = Route.useRouteContext();
  return (
    <div className="editorial-landscape min-h-full">
      <div className="mx-auto max-w-3xl px-4 py-7 sm:px-6 sm:py-10">
        <Link to="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
          ← Voltar
        </Link>
        <h1 className="editorial-heading mb-6 mt-3 text-3xl sm:text-4xl">Novo personagem</h1>
        <CharacterForm
          submitLabel="Criar"
          userId={user.id}
          onSubmit={async (v) => {
            const { hidden_truth, story_rules, ...character } = v;
            const { data, error } = await supabase
              .from("characters")
              .insert({
                ...character,
                user_id: user.id,
                ...(hidden_truth ? { hidden_truth } : {}),
                ...(story_rules ? { story_rules } : {}),
              })
              .select("id")
              .single();
            if (error) throw error;
            await qc.invalidateQueries({ queryKey: ["characters"] });
            navigate({ to: "/chat/$id", params: { id: data.id } });
          }}
        />
      </div>
    </div>
  );
}
