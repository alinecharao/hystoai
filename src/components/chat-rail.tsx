import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, MessageCircleMore, Play } from "lucide-react";
import { useMemo } from "react";
import { charactersQuery } from "@/lib/characters";
import {
  activeRailItem,
  buildLegacyRailItems,
  buildStoryRailItems,
  railNewConversationTarget,
  type ChatRailItem,
  type RailStory,
} from "@/lib/chat-rail";
import { supabase } from "@/integrations/supabase/client";

import { useCharacterImage } from "@/lib/character-portraits";
import { recentCharactersQuery } from "@/lib/recent-characters";

export const chatRailModeEnabled = import.meta.env["VITE_HYSTO_MULTI_STORIES"] === "true";

export function ChatRail({
  userId,
  horizontal = false,
  editorial = false,
  limit,
}: {
  userId: string;
  horizontal?: boolean;
  editorial?: boolean;
  limit?: number;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const {
    data: characters = [],
    isPending: loadingCharacters,
    isError: charactersError,
  } = useQuery(charactersQuery(userId));
  const characterIds = useMemo(() => characters.map((character) => character.id), [characters]);

  const {
    data: recent = [],
    isPending: loadingRecent,
    isError: recentError,
    refetch: refreshLegacy,
  } = useQuery({
    ...recentCharactersQuery(userId, characterIds),
    enabled: !chatRailModeEnabled && !loadingCharacters && !charactersError,
  });

  const {
    data: stories = [],
    isPending: loadingStories,
    isError: storiesError,
    refetch: refreshStories,
  } = useQuery({
    queryKey: ["chat-rail-stories", userId],
    enabled: chatRailModeEnabled && !loadingCharacters && !charactersError,
    staleTime: 30_000,
    queryFn: async ({ signal }): Promise<RailStory[]> => {
      const batchSize = 200;
      const all: RailStory[] = [];
      // Every active story belongs in the global rail. Fetch IDs and metadata
      // only, using paged reads rather than silently truncating after 200.
      for (let start = 0; ; start += batchSize) {
        const { data, error } = await supabase
          .from("stories")
          .select("id, character_id, title, updated_at, archived_at")
          .eq("user_id", userId)
          .is("archived_at", null)
          .order("updated_at", { ascending: false })
          .order("id", { ascending: false })
          .range(start, start + batchSize - 1)
          .abortSignal(signal);
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length < batchSize) break;
      }
      return all;
    },
  });

  const activeCharacterId = pathname.startsWith("/chat/")
    ? decodeURIComponent(pathname.slice("/chat/".length).split("/")[0] ?? "")
    : undefined;
  const items = useMemo(
    () =>
      chatRailModeEnabled
        ? buildStoryRailItems(characters, stories)
        : buildLegacyRailItems(characters, recent, activeCharacterId),
    [characters, stories, recent, activeCharacterId],
  );

  const target = railNewConversationTarget(pathname, items, chatRailModeEnabled);
  const loading = loadingCharacters || (chatRailModeEnabled ? loadingStories : loadingRecent);
  const error = charactersError || (chatRailModeEnabled ? storiesError : recentError);
  const duplicates = new Map<string, number>();
  for (const item of items)
    duplicates.set(item.characterId, (duplicates.get(item.characterId) ?? 0) + 1);

  const newLabel =
    target.kind === "library"
      ? "Abrir biblioteca e criar outra história"
      : "Escolher personagem para conversar";

  if (editorial) {
    return (
      <nav
        aria-label="Todas as conversas"
        className={
          limit
            ? "flex gap-3 overflow-x-auto p-1 -m-1 snap-x snap-mandatory lg:grid lg:grid-cols-2 lg:overflow-visible [&>a]:snap-start [&>a]:w-full [&>a]:shrink-0"
            : "grid gap-3 lg:grid-cols-2"
        }
      >
        {items.slice(0, limit).map((item) => (
          <EditorialStoryLink key={item.id} item={item} />
        ))}
        {loading && !items.length && (
          <p role="status" className="text-sm text-muted-foreground">
            Carregando histórias…
          </p>
        )}
        {error && (
          <button
            type="button"
            className="text-left text-sm text-primary underline"
            onClick={() => void (chatRailModeEnabled ? refreshStories() : refreshLegacy())}
          >
            Recarregar conversas
          </button>
        )}
        {!loading && !error && !items.length && (
          <p className="text-sm text-muted-foreground">
            Suas histórias aparecerão aqui quando você começar uma conversa.
          </p>
        )}
      </nav>
    );
  }

  const railClasses = horizontal
    ? "flex h-12 min-w-0 w-full items-center gap-2 rounded-[1.5rem] border border-border/65 bg-card/40 px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    : "flex h-full min-h-0 w-14 flex-col items-center gap-2 overflow-hidden rounded-[2rem] border border-border/65 bg-card/40 px-1 py-2.5";
  const listClasses = horizontal
    ? "flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    : "flex min-h-0 w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto overscroll-contain py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

  return (
    <nav aria-label="Todas as conversas" className={railClasses}>
      {target.kind === "library" ? (
        <Link
          to="/library/$characterId"
          params={{ characterId: target.characterId }}
          title={newLabel}
          aria-label={newLabel}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-foreground/85 transition hover:border-primary/70 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <MessageCircleMore className="size-4" aria-hidden="true" />
        </Link>
      ) : (
        <Link
          to="/dashboard"
          title={newLabel}
          aria-label={newLabel}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-foreground/85 transition hover:border-primary/70 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <MessageCircleMore className="size-4" aria-hidden="true" />
        </Link>
      )}
      {!horizontal && <div aria-hidden="true" className="h-px w-7 shrink-0 bg-border/70" />}

      <div className={listClasses}>
        {items.map((item) => {
          const active = activeRailItem(pathname, item);
          const title = item.storyTitle
            ? `${item.characterName} — ${item.storyTitle}`
            : item.characterName;
          const duplicatesExist = (duplicates.get(item.characterId) ?? 0) > 1;
          return (
            <div
              key={`${item.mode}:${item.id}`}
              className="relative flex shrink-0 flex-col items-center"
            >
              <ChatRailLink
                item={item}
                title={title}
                active={active}
                duplicated={duplicatesExist}
              />
            </div>
          );
        })}
        {loading && !items.length && (
          <span className="text-center text-[10px] text-muted-foreground">...</span>
        )}
        {error && (
          <button
            type="button"
            className="text-center text-[10px] text-muted-foreground underline"
            aria-label="Recarregar conversas"
            title="Recarregar conversas"
            onClick={() => {
              void (chatRailModeEnabled ? refreshStories() : refreshLegacy());
            }}
          >
            Recarregar
          </button>
        )}
        {!loading && !error && !items.length && (
          <span className="px-1 text-center text-[10px] leading-4 text-muted-foreground">
            {horizontal ? "Suas conversas aparecerão aqui" : "Sem conversas"}
          </span>
        )}
      </div>
    </nav>
  );
}

function ChatRailLink({
  item,
  title,
  active,
  duplicated,
}: {
  item: ChatRailItem;
  title: string;
  active: boolean;
  duplicated: boolean;
}) {
  const className = `group relative block size-9 shrink-0 overflow-visible rounded-full border-[1.5px] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${active ? "border-primary ring-2 ring-primary/35" : "border-border/80 hover:border-primary/70"}`;
  const image = useCharacterImage({ image_url: item.imageUrl, name: item.characterName });
  const content = (
    <>
      {image ? (
        <img
          referrerPolicy="no-referrer"
          src={image}
          alt=""
          loading="lazy"
          className="size-full rounded-full object-cover object-top"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-full items-center justify-center rounded-full bg-secondary text-xl"
        >
          {item.avatar || "✦"}
        </span>
      )}
      {duplicated && item.storyTitle && (
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -right-1 flex size-3.5 items-center justify-center rounded-full border border-background bg-primary text-[8px] font-bold text-primary-foreground"
        >
          {item.storyTitle.slice(0, 1).toUpperCase()}
        </span>
      )}
    </>
  );
  return item.mode === "story" ? (
    <Link
      to="/stories/$storyId"
      params={{ storyId: item.id }}
      title={title}
      aria-label={`Abrir conversa: ${title}`}
      aria-current={active ? "page" : undefined}
      className={className}
    >
      {content}
    </Link>
  ) : (
    <Link
      to="/chat/$id"
      params={{ id: item.characterId }}
      title={title}
      aria-label={`Abrir conversa: ${title}`}
      aria-current={active ? "page" : undefined}
      className={className}
    >
      {content}
    </Link>
  );
}

function EditorialStoryLink({ item }: { item: ChatRailItem }) {
  const image = useCharacterImage({ image_url: item.imageUrl, name: item.characterName });
  const title = item.storyTitle || item.characterName;
  const className =
    "editorial-frame flex min-w-0 items-center gap-3 bg-card/90 p-2.5 transition-colors hover:bg-accent/70 sm:gap-4";
  const content = (
    <>
      {image ? (
        <img
          src={image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-20 shrink-0 rounded-md object-cover object-top sm:size-24"
        />
      ) : (
        <div className="grid size-20 shrink-0 place-items-center rounded-md bg-secondary text-3xl sm:size-24">
          {item.avatar || "✦"}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h3 className="break-words font-display text-lg leading-tight sm:text-xl">{title}</h3>
        {item.storyTitle && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
            <BookOpen className="size-4 shrink-0" /> {item.characterName}
          </p>
        )}
        <span className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-primary/70 px-2.5 py-1 text-xs text-primary">
          <Play className="size-3" /> Continuar
        </span>
      </div>
    </>
  );
  return item.mode === "story" ? (
    <Link
      to="/stories/$storyId"
      params={{ storyId: item.id }}
      className={className}
      aria-label={`Abrir conversa: ${item.characterName} — ${title}`}
    >
      {content}
    </Link>
  ) : (
    <Link
      to="/chat/$id"
      params={{ id: item.characterId }}
      className={className}
      aria-label={`Abrir conversa: ${item.characterName}`}
    >
      {content}
    </Link>
  );
}
