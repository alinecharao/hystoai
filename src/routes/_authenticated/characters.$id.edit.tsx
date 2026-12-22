import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CharacterForm } from "@/components/CharacterForm";
import { characterEditQuery } from "@/lib/characters";

export const Route = createFileRoute("/_authenticated/characters/$id/edit")({
  head: () => ({
    meta: [
      { title: "Editar personagem — Hysto" },
      { name: "description", content: "Ajuste a personalidade e as instruções do personagem." },
      { property: "og:title", content: "Editar personagem — Hysto" },
      {
        property: "og:description",
        content: "Ajuste a personalidade e as instruções do personagem.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(characterEditQuery(params.id, context.user.id)),
  component: EditCharacter,
});

function EditCharacter() {
  const { id } = Route.useParams();
  const { user } = Route.useRouteContext();
  const { data } = useSuspenseQuery(characterEditQuery(id, user.id));
  const navigate = useNavigate();
  const qc = useQueryClient();

  if (data.user_id !== user.id)
    return <p className="p-6">Este personagem não pode ser editado nesta conta.</p>;
  return (
    <div className="editorial-landscape min-h-full">
      <div className="mx-auto max-w-3xl px-4 py-7 sm:px-6 sm:py-10">
        <Link to="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
          ← Voltar
        </Link>
        <h1 className="editorial-heading mb-6 mt-3 text-3xl sm:text-4xl">Editar {data.name}</h1>
        <CharacterForm
          initial={data}
          submitLabel="Salvar"
          userId={user.id}
          onSubmit={async (v) => {
            const { hidden_truth, story_rules, ...character } = v;
            const privateFields =
              data.hidden_truth !== undefined ||
              data.story_rules !== undefined ||
              hidden_truth ||
              story_rules
                ? { hidden_truth, story_rules }
                : {};
            const { error } = await supabase
              .from("characters")
              .update({ ...character, ...privateFields })
              .eq("id", id)
              .eq("user_id", user.id)
              .select("id")
              .single();
            if (error) throw error;
            await qc.invalidateQueries({ queryKey: ["characters"] });
            await qc.invalidateQueries({ queryKey: ["character", id] });
            await qc.invalidateQueries({ queryKey: ["character-edit", id] });
            navigate({ to: "/chat/$id", params: { id } });
          }}
          onDelete={async () => {
            const { error } = await supabase
              .from("characters")
              .delete()
              .eq("id", id)
              .eq("user_id", user.id);
            if (error) return alert(error.message);
            await qc.invalidateQueries({ queryKey: ["characters"] });
            navigate({ to: "/dashboard" });
          }}
        />
      </div>
    </div>
  );
}
