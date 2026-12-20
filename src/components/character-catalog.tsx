import { Link, useRouteContext } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Compass, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { memo, useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { charactersQuery, type CharacterSummary } from "@/lib/characters";
import { supabase } from "@/integrations/supabase/client";

import { useCharacterImage } from "@/lib/character-portraits";
import { recentCharactersQuery } from "@/lib/recent-characters";

const MULTI_STORIES_ENABLED = import.meta.env["VITE_HYSTO_MULTI_STORIES"] === "true";

export function Catalog({ mineOnly = false }: { mineOnly?: boolean }) {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const { data } = useSuspenseQuery(charactersQuery(user.id));
  const mine = useMemo(() => data.filter((c) => c.user_id === user.id), [data, user.id]);
  const presets = useMemo(() => data.filter((c) => !c.user_id), [data]);
  const [activeTab, setActiveTab] = useState<"all" | "mine" | "recent">("all");
  const [searchOpen, setSearchOpen] = useState(false);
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
  const featured = recents[0] ?? mine[0];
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
    <div className="h-full overflow-y-auto bg-background">
      <div className="mx-auto max-w-6xl px-3 pb-10 pt-5 sm:px-6 sm:pt-8">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-1">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase text-primary">
              {mineOnly ? "Sua biblioteca" : "Descubra sua próxima história"}
            </p>
            <h1 className="truncate font-display text-3xl sm:text-4xl">Personagens</h1>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full"
              aria-label="Buscar personagens"
              aria-expanded={searchOpen}
              onClick={() => {
                if (searchOpen) {
                  setSearch("");
                  setPage(1);
                }
                setSearchOpen(!searchOpen);
              }}
            >
              <Search />
            </Button>
            <Button asChild size="icon" className="rounded-full" aria-label="Criar personagem">
              <Link to="/characters/new">
                <Plus />
              </Link>
            </Button>
          </div>
        </div>

        {searchOpen && (
          <div className="mt-4 px-1">
            <label className="relative block">
              <span className="sr-only">Buscar por nome, gênero ou tema</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                autoFocus
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Buscar personagens"
                className="h-11 w-full rounded-md border border-input bg-card pl-10 pr-4 text-sm outline-none transition focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </label>
          </div>
        )}

        {!mineOnly && featured && (
          <section className="mt-7">
            <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-1">
              <h2 className="truncate text-sm font-semibold">
                {recents.length ? "Continue sua história" : "Seu personagem"}
              </h2>
              <span className="text-xs text-muted-foreground">Seus personagens</span>
            </div>
            <Link
              to="/chat/$id"
              params={{ id: featured.id }}
              className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-3 overflow-hidden rounded-lg border border-border bg-card p-2 transition-colors hover:border-primary/60"
            >
              <CharacterImage
                character={featured}
                eager
                className="aspect-square size-[5.5rem] rounded-md"
              />
              <div className="min-w-0">
                <h3 className="truncate font-semibold">{featured.name}</h3>
                <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                  {featured.opening_scene || featured.description}
                </p>
              </div>
              <span className="pr-2 text-xl text-primary" aria-hidden="true">
                →
              </span>
            </Link>
          </section>
        )}

        {!mineOnly && (
          <nav
            className="mt-8 flex gap-6 overflow-x-auto border-b border-border px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {visible.slice(0, page * 24).map((character) => (
                <CharacterCard
                  key={character.id}
                  character={character}
                  editable={character.user_id === user.id}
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
      onClick={onClick}
      className={`relative h-11 shrink-0 rounded-none px-0 text-sm ${active ? "text-foreground" : "text-muted-foreground"}`}
    >
      {children}
      {active && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary" />}
    </Button>
  );
}

const CharacterCard = memo(function CharacterCard({
  character,
  editable,
}: {
  character: CharacterSummary;
  editable: boolean;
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
    <article className="group relative aspect-[3/4] min-w-0 overflow-hidden rounded-md bg-card">
      <CharacterImage
        character={character}
        className="absolute inset-0 size-full transition duration-500 group-hover:scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/15 to-transparent" />
      <Link
        to="/chat/$id"
        params={{ id: character.id }}
        className="absolute inset-0"
        aria-label={`Abrir ${character.name}`}
      />
      {!MULTI_STORIES_ENABLED && (
        <button
          type="button"
          disabled={deleting}
          onClick={() => void deleteChat()}
          aria-label={`Excluir conversa com ${character.name}`}
          title="Excluir conversa (manter personagem)"
          className="absolute right-2 top-2 z-10 flex size-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-sm transition hover:bg-destructive disabled:opacity-50"
        >
          <Trash2 className="size-4" />
        </button>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 sm:p-4">
        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase text-primary">
          <Sparkles className="size-3" /> {character.tags[0] || character.gender || "História"}
        </div>
        <h2 className="truncate text-base font-bold sm:text-lg">{character.name}</h2>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-foreground/75 sm:text-sm">
          {character.description}
        </p>
        {editable && (
          <span className="mt-2 inline-block text-[10px] font-semibold uppercase text-primary">
            Criado por você
          </span>
        )}
      </div>
    </article>
  );
});
