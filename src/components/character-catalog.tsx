import { Link, useRouteContext } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Compass, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { memo, useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { charactersQuery, type CharacterSummary } from "@/lib/characters";
import { supabase } from "@/integrations/supabase/client";

import { useCharacterImage } from "@/lib/character-portraits";
import { ChatRail } from "@/components/chat-rail";
import { recentCharactersQuery } from "@/lib/recent-characters";

const MULTI_STORIES_ENABLED = import.meta.env["VITE_HYSTO_MULTI_STORIES"] === "true";

export function Catalog({ mineOnly = false }: { mineOnly?: boolean }) {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const { data } = useSuspenseQuery(charactersQuery(user.id));
  const mine = useMemo(() => data.filter((c) => c.user_id === user.id), [data, user.id]);
  const presets = useMemo(() => data.filter((c) => !c.user_id), [data]);
  const [activeTab, setActiveTab] = useState<"all" | "mine" | "recent">("all");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const characterIds = useMemo(() => data.map((character) => character.id), [data]);
  const { data: recent = [], isPending: recentPending } = useQuery({
    ...recentCharactersQuery(user.id, characterIds),
    enabled: !mineOnly,
  });
  const recentIds = useMemo(
    () =>
      [...recent]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((item) => item.characterId),
    [recent],
  );
  const characterById = useMemo(() => new Map(data.map((c) => [c.id, c])), [data]);
  const recents = useMemo(
    () =>
      recentIds
        .map((id) => characterById.get(id))
        .filter((item): item is CharacterSummary => Boolean(item)),
    [recentIds, characterById],
  );
  const visible = useMemo(() => {
    const selected = mineOnly
      ? mine
      : activeTab === "mine"
        ? mine
        : activeTab === "recent"
          ? recents
          : [...mine, ...presets];
    const query = deferredSearch.trim().toLocaleLowerCase("pt-BR");
    if (!query) return selected;
    return selected.filter((character) =>
      [character.name, character.description, character.gender, ...character.tags]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(query),
    );
  }, [activeTab, mine, mineOnly, presets, recents, deferredSearch]);

  return (
    <div className="editorial-landscape min-h-full">
      <div className="mx-auto max-w-7xl px-3 pb-10 pt-5 sm:px-7 sm:pt-9 xl:px-9">
        <h1 className="editorial-heading mb-6 text-4xl sm:text-5xl">
          {mineOnly ? "Personagens" : "Início"}
        </h1>
        <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Buscar por nome, gênero ou tema</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Buscar personagens"
              className="h-11 w-full rounded-full border border-input bg-card/85 pl-10 pr-4 text-sm outline-none transition focus:border-primary focus:ring-1 focus:ring-primary"
            />
          </label>
          <Button asChild className="editorial-action h-11 shrink-0" aria-label="Criar personagem">
            <Link to="/characters/new">
              <Plus /> <span className="hidden sm:inline">Novo personagem</span>
              <span className="sm:hidden">Novo</span>
            </Link>
          </Button>
        </div>
        {!mineOnly && (
          <section className="mt-7">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="editorial-heading text-2xl sm:text-3xl">Continue sua história</h2>
              <Link to="/my-stories" className="shrink-0 text-xs text-primary underline">
                Ver todas
              </Link>
            </div>
            <ChatRail userId={user.id} editorial limit={2} />
          </section>
        )}

        <h2 className="editorial-heading mt-8 text-2xl sm:text-3xl">
          {mineOnly || activeTab === "mine"
            ? "Seus personagens"
            : activeTab === "recent"
              ? "Personagens recentes"
              : "Personagens"}
        </h2>
        {!mineOnly && (
          <nav
            className="mt-2 flex gap-3 overflow-x-auto sm:gap-6 border-b border-border px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="Filtros do catálogo"
          >
            <Tab
              active={activeTab === "all"}
              onClick={() => {
                setActiveTab("all");
                setPage(1);
              }}
            >
              Para você
            </Tab>
            <Tab
              active={activeTab === "mine"}
              onClick={() => {
                setActiveTab("mine");
                setPage(1);
              }}
            >
              Seus personagens
            </Tab>
            <Tab
              active={activeTab === "recent"}
              onClick={() => {
                setActiveTab("recent");
                setPage(1);
              }}
            >
              Mais recentes
            </Tab>
          </nav>
        )}

        {!mineOnly && activeTab === "recent" && recentPending ? (
          <div className="grid min-h-48 place-items-center text-center">
            <p className="text-sm text-muted-foreground">Organizando suas histórias recentes...</p>
          </div>
        ) : visible.length > 0 ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
              {visible.slice(0, page * 24).map((character) => (
                <CharacterCard
                  key={character.id}
                  character={character}
                  editable={character.user_id === user.id}
                  showEdit={mineOnly && character.user_id === user.id}
                />
              ))}
            </div>
            {visible.length > page * 24 && (
              <div className="mt-5 text-center">
                <Button variant="outline" onClick={() => setPage((p) => p + 1)}>
                  Carregar mais personagens ({visible.length - page * 24})
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="grid min-h-64 place-items-center text-center">
            <div>
              <Compass className="mx-auto mb-3 size-7 text-primary" />
              <p className="text-sm text-muted-foreground">
                {search.trim()
                  ? "Nenhum personagem encontrado."
                  : activeTab === "recent"
                    ? "Nenhuma conversa iniciada ainda."
                    : "Você ainda não criou personagens."}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CharacterImage({
  character,
  className,
  eager = false,
}: {
  character: CharacterSummary;
  className: string;
  eager?: boolean;
}) {
  const image = useCharacterImage(character);
  if (image)
    return (
      <img
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        src={image}
        alt={character.name}
        className={`${className} object-cover object-top`}
      />
    );
  return (
    <div className={`${className} grid place-items-center bg-secondary text-5xl`}>
      {character.avatar}
    </div>
  );
}

function Tab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-pressed={active}
      onClick={onClick}
      className={`relative h-11 shrink-0 rounded-none px-0 text-xs sm:text-sm ${active ? "text-foreground" : "text-muted-foreground"}`}
    >
      {children}
      {active && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary" />}
    </Button>
  );
}

const CharacterCard = memo(function CharacterCard({
  character,
  editable,
  showEdit,
}: {
  character: CharacterSummary;
  editable: boolean;
  showEdit: boolean;
}) {
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const deleteChat = async () => {
    // Character-wide deletion is only defined for the legacy chat.
    // In multi-story mode, manage each conversation from its own library page.
    if (MULTI_STORIES_ENABLED) return;
    if (
      deleting ||
      !window.confirm(
        `Excluir permanentemente todas as mensagens da conversa com ${character.name}? O personagem será mantido.`,
      )
    )
      return;
    setDeleting(true);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Sessão expirada. Entre novamente.");
      const response = await fetch("/api/chat", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ characterId: character.id, all: true }),
      });
      if (!response.ok) throw new Error("Não foi possível excluir a conversa.");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["messages", character.id] }),
        qc.invalidateQueries({ queryKey: ["chat-rail-legacy"] }),
      ]);
      window.alert("Conversa excluída. O personagem foi mantido.");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Erro ao excluir conversa.");
    } finally {
      setDeleting(false);
    }
  };
  return (
    <article className="editorial-frame group relative min-w-0 overflow-hidden bg-card">
      <CharacterImage
        character={character}
        className="aspect-[3/4] w-full transition duration-300 motion-safe:group-hover:scale-[1.025]"
      />
      <Link
        to="/chat/$id"
        params={{ id: character.id }}
        className="absolute inset-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        aria-label={`Abrir ${character.name}`}
      />
      {!MULTI_STORIES_ENABLED && (
        <button
          type="button"
          disabled={deleting}
          onClick={() => void deleteChat()}
          aria-label={`Excluir conversa com ${character.name}`}
          title="Excluir conversa (manter personagem)"
          className="absolute right-2 top-2 z-10 flex size-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-sm transition hover:bg-destructive hover:text-destructive-foreground disabled:opacity-50"
        >
          <Trash2 className="size-4" />
        </button>
      )}
      <div className="pointer-events-none relative border-t border-border bg-card px-2 py-3 text-center">
        <h2 className="truncate font-display text-lg sm:text-xl">{character.name}</h2>
        <span aria-hidden="true" className="block text-xs text-primary">
          ─ ✦ ─
        </span>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {character.description}
        </p>
        {editable && <span className="mt-1 block text-[10px] text-primary">Criado por você</span>}
        {showEdit && (
          <Button
            asChild
            variant="outline"
            className="pointer-events-auto relative z-10 mt-3 h-11 w-full border-primary/50 text-primary hover:border-primary hover:bg-primary/10 hover:text-primary"
          >
            <Link
              to="/characters/$id/edit"
              params={{ id: character.id }}
              aria-label={`Editar ${character.name}`}
            >
              <Pencil aria-hidden="true" /> Editar
            </Link>
          </Button>
        )}
      </div>
    </article>
  );
});
