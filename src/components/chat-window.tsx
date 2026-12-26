import { EditorialLoading } from "@/components/editorial-feedback";
import {
  assistantTurnOrdinals,
  EMPTY_OVERVIEW,
  indexVersionOverview,
  samePersistedRows,
  summarizeVersionRows,
  type VersionOverview,
} from "@/lib/chat-performance";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  Brain,
  BookMarked,
  Play,
  Search,
  ArrowUpRight,
  MessageCircleMore,
  Send,
  UserRound,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Trash2,
  X,
  BookOpen,
  Settings2,
  ImageIcon,
  Film,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { StickToBottomContext } from "use-stick-to-bottom";
import { HistoryHighlight } from "@/components/history-highlight";
import {
  historyContextRange,
  historyVisibleCount,
  scrollToHistoryMessage,
} from "@/lib/history-navigation";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { MessageResponse } from "@/components/ai-elements/message";
import { ChatRail } from "@/components/chat-rail";
import {
  PromptInput,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { StoryMemoryDialog } from "@/components/story-memory-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConversationMenu, type ConversationMenuTab } from "@/components/conversation-menu";
import { DossierPortrait, DossierRule, DossierSection } from "@/components/editorial-dossier";
import { parseSupportingCastMode } from "@/lib/supporting-cast";
import { VisualCaptureDialog, VisualMomentCard } from "@/components/visual-capture-dialog";
import { shouldSuggestVisual, type VisualAnchor, type VisualType } from "@/lib/visual-capture";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { supabase } from "@/integrations/supabase/client";
import { activeChatTurnIds } from "@/lib/chat-validation";
import {
  chatStorage,
  readPendingTurn,
  savePendingTurn,
  clearPendingTurn,
  type PendingTurn,
} from "@/lib/chat-local-storage";
import { readDraft, saveDraft } from "@/lib/chat-drafts";
import { responseVersionEntries } from "@/lib/response-version-history";
import { historyPageRange, historyPageRows } from "@/lib/history-pagination";
import { readStoryExport, saveStoryExportFile } from "@/lib/story-export";
import { latestPendingUserTurn, toPersistedChatMessages } from "@/lib/chat-reconciliation";
import type { MemoryMessageSelection } from "@/components/curated-memory-panel";
import { CHARACTER_KNOWLEDGE_LABELS, parseCharacterKnowledgeMode } from "@/lib/character-knowledge";
import {
  messagesQuery,
  parseCommand,
  parseNarrativeSegments,
  commandMarker,
  type Character,
} from "@/lib/characters";

import { storyMessagesQuery, type Story } from "@/lib/stories";
import { useCharacterImage } from "@/lib/character-portraits";
import { visibleNarrativeText } from "@/lib/narrative-segments";
import { resolveLegacyStory, scopeConversation } from "@/lib/legacy-story";
import type { User } from "@supabase/supabase-js";

import { useChatPreferences, type AiProvider } from "@/lib/chat-preferences";
import { usePrivatePortrait } from "@/lib/private-portraits";
import { historyMatches, insertThought } from "@/lib/chat-editor";
import { updateScenePresence, presenceAfterTurn, sceneThoughtSegments } from "@/lib/scene-presence";

const AI_PROVIDER_LABELS: Record<AiProvider, string> = {
  auto: "Automático",
  gemini: "Gemini",
  groq: "Groq",
  openrouter: "OpenRouter",
  kimi: "Kimi",
  openai: "OpenAI",
};

function Avatar({
  character,
  image,
  className,
}: {
  character: Character;
  image: string;
  className: string;
}) {
  if (image)
    return (
      <img
        referrerPolicy="no-referrer"
        src={image}
        alt=""
        className={`${className} shrink-0 rounded-full border border-border object-cover object-top`}
      />
    );
  return (
    <span
      aria-hidden="true"
      className={`${className} flex shrink-0 items-center justify-center rounded-full border border-border bg-secondary`}
    >
      {character.avatar}
    </span>
  );
}

type HistoryRow = { id: string; role: string; content: string; index: number };
type HistoryJump = { id: string; query: string };

type Persona = {
  id: string;
  name: string;
  description: string;
  role_description?: string;
  is_default?: boolean;
  photo_url?: string;
};

export function ChatWindow({
  character,
  story,
  stored,
  user,
}: {
  character: Character;
  story?: Story;
  stored: { id: string; role: string; content: string; reply_to_message_id: string | null }[];
  user: User;
}) {
  const storyId = story?.id;
  const conversationId = storyId ?? character.id;
  const api = story ? "/api/story-chat" : "/api/chat";
  const messageQuery = storyId
    ? storyMessagesQuery(user.id, storyId)
    : messagesQuery(character.id, user.id);
  const versionsKey = [
    story ? "story-response-versions" : "response-versions",
    user.id,
    conversationId,
  ];
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: chatFeatureFlags } = useQuery({
    queryKey: [story ? "chat-feature-story-response-versions" : "chat-feature-response-versions"],
    queryFn: async () => {
      const response = await fetch(api, { method: "GET", cache: "no-store" });
      if (!response.ok) return { responseVersions: false, recovery: false };
      const result = (await response.json()) as { responseVersions?: boolean; recovery?: boolean };
      return {
        responseVersions: result.responseVersions === true,
        recovery: result.recovery === true,
      };
    },
    staleTime: 30_000,
  });
  const responseVersionsEnabled = chatFeatureFlags?.responseVersions ?? false;
  const recoveryEnabled = chatFeatureFlags?.recovery ?? false;
  const assistantIds = useMemo(
    () => stored.filter((item) => item.role === "assistant").map((item) => item.id),
    [stored],
  );
  const latestAssistantId = stored.at(-1)?.role === "assistant" ? stored.at(-1)!.id : null;
  const {
    data: responseVersions = EMPTY_OVERVIEW,
    isError: versionsLoadError,
    refetch: refreshVersions,
  } = useQuery({
    queryKey: [...versionsKey, assistantIds, latestAssistantId],
    enabled: assistantIds.length > 0,
    staleTime: 30_000,
    queryFn: async ({ signal }): Promise<VersionOverview[]> => {
      const id = storyId ?? (await resolveLegacyStory(supabase, user.id, character.id));
      if (!id) return [];
      const { data, error } = await supabase
        .rpc("chat_version_overview", {
          p_story_id: id,
          p_assistant_ids: assistantIds,
          p_latest_id: latestAssistantId!,
        })
        .abortSignal(signal);
      if (error?.code === "PGRST202" || error?.code === "42883") {
        const rows: {
          id: string;
          assistant_message_id: string;
          content: string;
          is_selected: boolean;
        }[] = [];
        for (let start = 0; ; start += 200) {
          const { data: fallback, error: readError } = await supabase
            .from("assistant_response_versions")
            .select("id,assistant_message_id,content,is_selected")
            .eq("story_id", id)
            .eq("user_id", user.id)
            .eq("character_id", character.id)
            .in("assistant_message_id", assistantIds)
            .order("created_at")
            .order("id")
            .range(start, start + 199)
            .abortSignal(signal);
          if (readError) throw readError;
          rows.push(...(fallback ?? []));
          if (!fallback || fallback.length < 200) break;
        }
        return summarizeVersionRows(rows, latestAssistantId);
      }
      if (error) throw error;
      return data ?? [];
    },
  });
  const versionsByMessage = useMemo(
    () => indexVersionOverview(responseVersions),
    [responseVersions],
  );
  const persistedById = useMemo(() => new Map(stored.map((row) => [row.id, row])), [stored]);
  const [versionViewerMessageId, setVersionViewerMessageId] = useState<string | null>(null);
  // Always fetch the original and its alternatives by persisted message ID.
  // Historical responses may be older than the 100-message chat window.
  const {
    data: viewedVersions,
    isPending: viewedVersionsLoading,
    error: viewedVersionsError,
  } = useQuery({
    queryKey: ["response-version-detail", user.id, conversationId, versionViewerMessageId],
    enabled: responseVersionsEnabled && versionViewerMessageId !== null,
    queryFn: async () => {
      if (!versionViewerMessageId) throw new Error("Mensagem não selecionada.");
      const { data: source, error: sourceError } = await scopeConversation(
        supabase.from("messages").select("id, content, role"),
        storyId ?? (await resolveLegacyStory(supabase, user.id, character.id)),
      )
        .eq("id", versionViewerMessageId)
        .eq("user_id", user.id)
        .eq("character_id", character.id)
        .eq("role", "assistant")
        .maybeSingle();
      if (sourceError || !source) throw new Error("Não foi possível carregar a resposta original.");
      const { data: alternatives, error: alternativesError } = await scopeConversation(
        supabase.from("assistant_response_versions").select("id, content, is_selected"),
        storyId ?? (await resolveLegacyStory(supabase, user.id, character.id)),
      )
        .eq("user_id", user.id)
        .eq("character_id", character.id)
        .eq("assistant_message_id", source.id)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });
      if (alternativesError)
        throw new Error("Não foi possível carregar as versões desta resposta.");
      return responseVersionEntries(source.content, alternatives ?? []);
    },
    staleTime: 0,
  });

  const [versionChanging, setVersionChanging] = useState(false);
  const [deletingMessages, setDeletingMessages] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [input, setInput] = useState("");
  const [draftLoaded, setDraftLoaded] = useState(false);
  const sendingLock = useRef(false);
  const [visibleCount, setVisibleCount] = useState(15);
  const {
    value: preferences,
    update: updatePreferences,
    ready: preferencesReady,
    syncState,
  } = useChatPreferences(user.id, character.id, story);
  const showThoughts = preferences.thoughts;
  const aiProvider = preferences.provider;
  const knowledgeMode = preferences.knowledge;
  const supportingCastMode = preferences.supporting;
  const visualMode = preferences.visualMode;
  const visualFrequency = preferences.visualFrequency;
  const changeThoughts = (value: boolean) => updatePreferences({ thoughts: value });
  const changeAiProvider = (value: AiProvider) => updatePreferences({ provider: value });
  const changeKnowledgeMode = (value: string) =>
    updatePreferences({ knowledge: parseCharacterKnowledgeMode(value) });
  const changeSupportingCast = (value: unknown) =>
    updatePreferences({ supporting: parseSupportingCastMode(value) });
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const formatThought = () => {
    const el = composerRef.current;
    const result = insertThought(
      input,
      el?.selectionStart ?? input.length,
      el?.selectionEnd ?? input.length,
    );
    setInput(result.text);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(result.start, result.end);
    });
  };
  const [openInfo, setOpenInfo] = useState(false);
  const [conversationMenuOpen, setConversationMenuOpen] = useState(false);
  const [conversationMenuTab, setConversationMenuTab] = useState<ConversationMenuTab>("guide");
  const openConversationMenu = (tab: ConversationMenuTab) => {
    setConversationMenuTab(tab);
    setConversationMenuOpen(true);
  };
  const [historyDialog, setHistoryDialog] = useState(false);
  const [storyMemoryDialog, setStoryMemoryDialog] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [visualType, setVisualType] = useState<VisualType>("image");
  const [visualAnchor, setVisualAnchor] = useState<VisualAnchor | null>(null);
  const [visualOpen, setVisualOpen] = useState(false);
  const openVisual = (type: VisualType, anchor: VisualAnchor | null) => {
    setVisualType(type);
    setVisualAnchor(anchor);
    setVisualOpen(true);
  };
  const [memorySelectedMessage, setMemorySelectedMessage] = useState<MemoryMessageSelection>(null);
  const [historyPage, setHistoryPage] = useState(0);
  const [historySearchInput, setHistorySearchInput] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [historyRows, setHistoryRows] = useState<HistoryRow[]>([]);
  const [historyJump, setHistoryJump] = useState<HistoryJump | null>(null);
  const [archiveRows, setArchiveRows] = useState<HistoryRow[] | null>(null);
  const [historyJumpLoading, setHistoryJumpLoading] = useState(false);
  const jumpClosingRef = useRef(false);
  const conversationContext = useRef<StickToBottomContext | null>(null);
  const archiveScrollRef = useRef<HTMLDivElement | null>(null);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyRequestIdRef = useRef(0);
  const historyScrollRef = useRef<HTMLDivElement | null>(null);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [personasReady, setPersonasReady] = useState(false);
  const [personaLoadError, setPersonaLoadError] = useState(false);
  const personaId =
    preferences.persona === "none"
      ? "none"
      : preferences.persona
        ? personas.some((p) => p.id === preferences.persona)
          ? preferences.persona
          : "none"
        : (personas.find((p) => p.is_default)?.id ?? "none");
  const chatReady = preferencesReady && personasReady;
  const [personaDialog, setPersonaDialog] = useState(false);
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null);
  const [personaName, setPersonaName] = useState("");
  const [personaDescription, setPersonaDescription] = useState("");
  const [personaSaving, setPersonaSaving] = useState(false);
  const activePersona = personas.find((persona) => persona.id === personaId);
  const personaPortrait = usePrivatePortrait(activePersona?.photo_url ?? null, "persona-photos");
  const personaIdRef = useRef(personaId);
  personaIdRef.current = personaId;
  const [errorHidden, setErrorHidden] = useState(false);
  const [generationNotice, setGenerationNotice] = useState<string | null>(null);
  const thoughtsRef = useRef(showThoughts);
  const aiProviderRef = useRef<AiProvider>(aiProvider);
  const knowledgeModeRef = useRef(knowledgeMode);
  const supportingCastRef = useRef(supportingCastMode);
  thoughtsRef.current = showThoughts;
  aiProviderRef.current = aiProvider;
  knowledgeModeRef.current = knowledgeMode;
  supportingCastRef.current = supportingCastMode;

  useEffect(() => {
    // Read first, then persist subsequent edits. The initial empty render
    // must not overwrite the draft before React applies the restored value.
    setInput(readDraft(chatStorage, user.id, conversationId));
    setDraftLoaded(true);
  }, [user.id, conversationId]);

  useEffect(() => {
    if (!draftLoaded) return;
    saveDraft(chatStorage, user.id, conversationId, input);
  }, [input, user.id, conversationId, draftLoaded]);

  const image = useCharacterImage(character);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase
        .from("personas")
        .select("id, name, description, role_description, is_default, photo_url")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });
      if (error) {
        console.warn("personas_load_failed");
        if (!cancelled) setPersonaLoadError(true);
        return;
      }
      if (cancelled) return;
      const items = (data ?? []) as Persona[];
      setPersonas(items);
      setPersonasReady(true);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [user.id, conversationId]);

  useEffect(() => {
    if (!chatReady) return;
    // Pin the first effective choice. Deleting a persona leaves an explicit
    // "none" rather than silently switching an existing chat to another one.
    if (
      preferences.persona === null ||
      (preferences.persona !== "none" && !personas.some((p) => p.id === preferences.persona))
    )
      updatePreferences({ persona: personaId });
    // The update function is scoped to the keyed chat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatReady, preferences.persona, personaId, personas]);
  const selectPersona = (id: string) => {
    updatePreferences({ persona: id });
  };

  const openPersonaEditor = (persona?: Persona) => {
    setEditingPersonaId(persona?.id ?? null);
    setPersonaName(persona?.name ?? "");
    setPersonaDescription(persona?.role_description?.trim() || persona?.description || "");
    setPersonaDialog(true);
  };

  const savePersona = async () => {
    const name = personaName.trim();
    if (!name || personaSaving) return;
    setPersonaSaving(true);
    try {
      const payload = {
        name,
        description: personaDescription.trim(),
        role_description: personaDescription.trim(),
        user_id: user.id,
      };
      const query = editingPersonaId
        ? supabase
            .from("personas")
            .update(payload as never)
            .eq("id", editingPersonaId)
            .eq("user_id", user.id)
        : supabase.from("personas").insert(payload as never);
      const { data, error } = await query
        .select("id, name, description, role_description, is_default, photo_url")
        .single();
      if (error) throw error;
      const saved = data as Persona;
      setPersonas((current) => [...current.filter((p) => p.id !== saved.id), saved]);
      selectPersona(saved.id);
      setPersonaDialog(false);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Não foi possível salvar a persona.");
    } finally {
      setPersonaSaving(false);
    }
  };

  const deletePersona = async () => {
    if (!editingPersonaId || !confirm("Excluir esta persona? Suas mensagens serão preservadas."))
      return;
    setPersonaSaving(true);
    try {
      const { error } = await supabase
        .from("personas")
        .delete()
        .eq("id", editingPersonaId)
        .eq("user_id", user.id);
      if (error) throw error;
      setPersonas((current) => current.filter((p) => p.id !== editingPersonaId));
      if (personaId === editingPersonaId) selectPersona("none");
      setPersonaDialog(false);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Não foi possível excluir a persona.");
    } finally {
      setPersonaSaving(false);
    }
  };

  const fetchHistoryRows = async (
    scopeId: string | null,
    from: number,
    to: number,
  ): Promise<HistoryRow[]> => {
    const { data, error } = await scopeConversation(
      supabase.from("messages").select("id, role, content"),
      scopeId,
    )
      .eq("character_id", character.id)
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
    if (error) throw error;
    const rows = (data ?? []).map((row, index) => ({ ...row, index: from + index }));
    const ids = rows.filter((item) => item.role === "assistant").map((item) => item.id);
    if (!ids.length) return rows;
    const { data: selected, error: selectionError } = await scopeConversation(
      supabase.from("assistant_response_versions").select("assistant_message_id, content"),
      scopeId,
    )
      .eq("character_id", character.id)
      .eq("user_id", user.id)
      .eq("is_selected", true)
      .in("assistant_message_id", ids);
    if (selectionError) throw selectionError;
    const byId = new Map((selected ?? []).map((item) => [item.assistant_message_id, item.content]));
    return rows.map((item) => ({ ...item, content: byId.get(item.id) ?? item.content }));
  };

  const loadHistoryPage = async (page: number, search = historySearch) => {
    const requestId = ++historyRequestIdRef.current;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const scopeId = storyId ?? (await resolveLegacyStory(supabase, user.id, character.id));
      const bounds = historyPageRange(page);
      let pageRows;
      if (!search.trim()) pageRows = await fetchHistoryRows(scopeId, bounds.from, bounds.to);
      else {
        const matched: HistoryRow[] = [];
        let seen = 0;
        const batchSize = 100;
        for (let offset = 0; ; offset += batchSize) {
          if (requestId !== historyRequestIdRef.current) return;
          const rows = await fetchHistoryRows(scopeId, offset, offset + batchSize - 1);
          if (requestId !== historyRequestIdRef.current) return;
          for (const row of rows) {
            const visible = historyText(row);
            if (historyMatches(visible, search)) {
              if (seen >= bounds.from) matched.push(row);
              seen++;
              if (matched.length > bounds.to - bounds.from) break;
            }
          }
          if (matched.length > bounds.to - bounds.from || rows.length < batchSize) break;
        }
        pageRows = matched;
      }
      if (requestId !== historyRequestIdRef.current) return;
      const result = historyPageRows(pageRows);
      setHistoryRows(result.rows);
      setHistoryHasMore(result.hasMore);
      setHistoryPage(page);
      if (historyScrollRef.current) historyScrollRef.current.scrollTop = 0;
    } catch (error) {
      if (requestId === historyRequestIdRef.current)
        setHistoryError(
          error instanceof Error ? error.message : "Não foi possível carregar o histórico.",
        );
    } finally {
      if (requestId === historyRequestIdRef.current) setHistoryLoading(false);
    }
  };
  const openHistory = () => {
    setHistoryDialog(true);
    setHistoryJumpLoading(false);
    void loadHistoryPage(historyPage, historySearch);
  };

  const initial = useMemo<UIMessage[]>(() => toPersistedChatMessages(stored), [stored]);
  const regenerateIdRef = useRef<string | null>(null);
  const pendingClientMessageIdRef = useRef<string | null>(null);
  const [unconfirmedTurn, setUnconfirmedTurn] = useState<PendingTurn | null>(() =>
    readPendingTurn(chatStorage, user.id, conversationId),
  );
  const [checkingTurn, setCheckingTurn] = useState(false);
  const [turnCheckError, setTurnCheckError] = useState<string | null>(null);
  const submittedTurnRef = useRef<{ id: string; text: string } | null>(null);
  const retryMessageIdRef = useRef<string | null>(null);
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api,
        headers: async (): Promise<Record<string, string>> => {
          const { data } = await supabase.auth.getSession();
          return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
        },
        prepareSendMessagesRequest: ({ messages, headers }) => {
          // SDK regeneration may still expose the previous assistant while
          // preparing its request. Always send the real preceding user turn.
          const last = regenerateIdRef.current
            ? [...messages].reverse().find((item) => item.role === "user")
            : messages[messages.length - 1];
          const text = (last?.parts ?? [])
            .map((part) => (part.type === "text" ? part.text : ""))
            .join("");
          return {
            ...(headers ? { headers } : {}),
            body: {
              ...(storyId ? { storyId } : {}),
              characterId: character.id,
              text,
              thoughts: thoughtsRef.current,
              provider: aiProviderRef.current,
              knowledgeMode: knowledgeModeRef.current,
              supportingCastMode: supportingCastRef.current,
              personaId: personaIdRef.current === "none" ? null : personaIdRef.current,
              clientMessageId: pendingClientMessageIdRef.current,
              ...activeChatTurnIds(regenerateIdRef.current, retryMessageIdRef.current),
            },
          };
        },
      }),
    [api, character.id, storyId],
  );
  const { messages, sendMessage, regenerate, status, error, setMessages, stop } = useChat({
    id: conversationId,
    messages: initial,
    transport,
    throttle: 50,
    onData: (part) => {
      if (part.type === "data-chat-notice" && typeof part.data === "string")
        setGenerationNotice(part.data);
    },
    onFinish: ({ isError }) => {
      // The SDK also calls onFinish after onError; reconciliation must run only once.
      if (isError) return;
      regenerateIdRef.current = null;
      retryMessageIdRef.current = null;
      pendingClientMessageIdRef.current = null;
      const finishedTurn = submittedTurnRef.current;
      submittedTurnRef.current = null;
      // Keep the lock until the persisted conversation is synchronized.
      void reconcileFinishedTurn(true, finishedTurn);
    },
    onError: () => {
      const failedTurn = submittedTurnRef.current;
      submittedTurnRef.current = null;
      regenerateIdRef.current = null;
      retryMessageIdRef.current = null;
      pendingClientMessageIdRef.current = null;
      // Stream errors do not always reject sendMessage. Keep the local
      // copy until the exact client UUID is confirmed on the server.
      void reconcileFinishedTurn(true, failedTurn);
    },
  });

  async function reconcileFinishedTurn(
    restorePersistedState: boolean,
    failedTurn: { id: string; text: string } | null = null,
  ) {
    try {
      const [fresh] = await Promise.all([
        qc.fetchQuery(messageQuery),
        qc.invalidateQueries({ queryKey: versionsKey }),
        qc.invalidateQueries({ queryKey: ["story-memory", character.id, user.id] }),
        qc.invalidateQueries({
          queryKey: [story ? "chat-rail-stories" : "chat-rail-legacy", user.id],
        }),
      ]);
      if (failedTurn) await verifyPendingTurn(failedTurn);
      // Regeneration SDK replies have temporary IDs. Always use the real
      // database rows instead of reapplying a stale render-time initial array.
      if (restorePersistedState || failedTurn) setMessages(toPersistedChatMessages(fresh));
    } catch {
      console.warn("hysto_chat_reconciliation_failed");
      // Never guess an ID or clear a conversation after a failed refresh.
    } finally {
      sendingLock.current = false;
    }
  }

  // useChat only consumes initial messages on mount. Refresh its local state
  // when the persisted history changes, but never during an active generation.
  const syncedStoredRows = useRef(stored);
  useEffect(() => {
    if (status === "submitted" || status === "streaming") return;
    if (samePersistedRows(syncedStoredRows.current, stored)) return;
    syncedStoredRows.current = stored;
    setMessages(initial);
  }, [stored, initial, setMessages, status]);

  useEffect(() => {
    if (error) setErrorHidden(false);
  }, [error]);

  const busy = status === "submitted" || status === "streaming";
  async function verifyPendingTurn(turn: PendingTurn) {
    // Exact persisted UUID, not the latest 100 cached messages.
    const id = storyId ?? (await resolveLegacyStory(supabase, user.id, character.id));
    const { data, error } = await scopeConversation(
      supabase
        .from("messages")
        .select("id")
        .eq("id", turn.id)
        .eq("user_id", user.id)
        .eq("character_id", character.id)
        .eq("role", "user"),
      id,
    ).maybeSingle();
    if (error) throw error;
    if (data) {
      clearPendingTurn(chatStorage, user.id, conversationId, turn.id);
      setUnconfirmedTurn((current) => (current?.id === turn.id ? null : current));
      return true;
    }
    return false;
  }
  async function checkUnconfirmed() {
    if (!unconfirmedTurn || checkingTurn || busy) return;
    setCheckingTurn(true);
    setTurnCheckError(null);
    try {
      const found = await verifyPendingTurn(unconfirmedTurn);
      const fresh = await qc.fetchQuery(messageQuery);
      setMessages(toPersistedChatMessages(fresh));
      if (!found)
        setTurnCheckError(
          "O envio não foi encontrado. Você pode repetir exatamente o mesmo envio, sem gerar outro identificador.",
        );
    } catch {
      setTurnCheckError("Não foi possível consultar o histórico. A cópia continua preservada.");
    } finally {
      setCheckingTurn(false);
    }
  }
  const sendOnce = (text: string, retry?: PendingTurn) => {
    if (
      !chatReady ||
      sendingLock.current ||
      busy ||
      versionChanging ||
      !text.trim() ||
      text.length > 50000
    )
      return;
    const existing = readPendingTurn(chatStorage, user.id, conversationId);
    if (existing && existing.id !== retry?.id) {
      setUnconfirmedTurn(existing);
      return;
    }
    setHistoryJump(null);
    sendingLock.current = true;
    setErrorHidden(true);
    setGenerationNotice(null);
    const clientMessageId = retry?.id ?? crypto.randomUUID();
    savePendingTurn(chatStorage, user.id, conversationId, { id: clientMessageId, text });
    setUnconfirmedTurn({ id: clientMessageId, text });
    setTurnCheckError(null);
    pendingClientMessageIdRef.current = clientMessageId;
    submittedTurnRef.current = { id: clientMessageId, text };
    void sendMessage({ text }).catch(async () => {
      console.error("chat_send_failed");
      try {
        const saved = await qc.fetchQuery(messageQuery);
        await verifyPendingTurn({ id: clientMessageId, text });
        // A failed request must not leave an optimistic, unsaved SDK turn
        // visible after the authoritative database snapshot is available.
        setMessages(toPersistedChatMessages(saved));
      } catch {
        console.warn("chat_send_verify_failed");
        // Unknown persistence status: do not prompt a potentially duplicate send.
      } finally {
        if (pendingClientMessageIdRef.current === clientMessageId) {
          pendingClientMessageIdRef.current = null;
        }
        if (submittedTurnRef.current?.id === clientMessageId) {
          submittedTurnRef.current = null;
        }
        sendingLock.current = false;
      }
    });
  };
  /** SDK stop() does not reliably trigger onError/onFinish on cancellation.
   * Reconcile against saved rows and release the local send lock explicitly,
   * so the user can resume an interrupted turn without duplicating its UUID.
   */
  const stopAndReconcile = () => {
    if (!sendingLock.current && !busy) return;
    const interruptedTurn = submittedTurnRef.current;
    stop();
    regenerateIdRef.current = null;
    retryMessageIdRef.current = null;
    pendingClientMessageIdRef.current = null;
    submittedTurnRef.current = null;
    // A cancellation is also a failed send if the server never saved it.
    // Rehydrate from the authoritative server state and verify the local copy.
    void reconcileFinishedTurn(true, interruptedTurn);
  };

  const readableChatError = useMemo(() => {
    const raw = error?.message?.trim();
    if (!raw) return "Não foi possível obter resposta.";
    try {
      const parsed = JSON.parse(raw) as { error?: unknown; message?: unknown };
      if (typeof parsed.error === "string" && parsed.error.trim()) return parsed.error;
      if (typeof parsed.message === "string" && parsed.message.trim()) return parsed.message;
    } catch {
      // A mensagem não é JSON: exibe o texto original.
    }
    return raw;
  }, [error]);
  const visibleMessageStart = Math.max(0, messages.length - visibleCount);
  const visibleMessages = messages.slice(visibleMessageStart);
  const absentByMessage = useMemo(() => {
    const result = new Set<string>();
    let presence: ReturnType<typeof updateScenePresence> = "unknown";
    for (const m of messages) {
      if (m.role === "assistant" && presence === "absent") result.add(m.id);
      presence = presenceAfterTurn(
        character.name,
        {
          role: m.role,
          content:
            m.role === "assistant"
              ? (versionsByMessage.get(m.id)?.selected_content ?? messageText(m))
              : messageText(m),
        },
        presence,
      );
    }
    return result;
  }, [messages, character.name, versionsByMessage]);
  const historyText = (row: HistoryRow) =>
    row.role === "assistant"
      ? sceneThoughtSegments(character.name, row.content)
          .filter(
            (segment) => segment.type === "body" || (showThoughts && !absentByMessage.has(row.id)),
          )
          .map((segment) => segment.text)
          .join("\n")
      : (parseCommand(row.content)?.label ?? visibleNarrativeText(row.content, true));

  const goToHistoryMessage = async (row: HistoryRow) => {
    if (historyLoading || historyJumpLoading) return;
    setHistoryError(null);
    const query = historySearch;
    const count = historyVisibleCount(
      messages.map((message) => message.id),
      row.id,
      visibleCount,
    );
    if (count !== null) {
      setArchiveRows(null);
      conversationContext.current?.stopScroll();
      setVisibleCount(count);
    } else {
      const requestId = ++historyRequestIdRef.current;
      setHistoryJumpLoading(true);
      try {
        const scopeId = storyId ?? (await resolveLegacyStory(supabase, user.id, character.id));
        const { from, to } = historyContextRange(row.index);
        const context = await fetchHistoryRows(scopeId, from, to);
        if (requestId !== historyRequestIdRef.current) return;
        if (!context.some((item) => item.id === row.id))
          throw new Error(
            "A mensagem mudou de posição ou foi excluída. Atualize a busca e tente novamente.",
          );
        setArchiveRows(context);
      } catch (error) {
        if (requestId === historyRequestIdRef.current)
          setHistoryError(
            error instanceof Error ? error.message : "Não foi possível abrir a mensagem.",
          );
        return;
      } finally {
        if (requestId === historyRequestIdRef.current) setHistoryJumpLoading(false);
      }
    }
    jumpClosingRef.current = true;
    setHistoryJump({ id: row.id, query });
    setHistoryDialog(false);
  };

  useEffect(() => {
    if (!historyJump || historyDialog) return;
    let cleanup: (() => void) | undefined;
    const frame = requestAnimationFrame(() => {
      const scroll = archiveRows
        ? archiveScrollRef.current
        : conversationContext.current?.scrollRef.current;
      if (!scroll) return;
      if (!archiveRows) conversationContext.current?.stopScroll();
      cleanup = scrollToHistoryMessage(scroll, historyJump.id, historyJump.query);
    });
    return () => {
      cancelAnimationFrame(frame);
      cleanup?.();
    };
  }, [historyJump, archiveRows, historyDialog]);

  const returnToRecent = () => {
    setHistoryJump(null);
    setArchiveRows(null);
    setVisibleCount(15);
    requestAnimationFrame(() => void conversationContext.current?.scrollToBottom("instant"));
  };

  const assistantOrdinals = useMemo(() => assistantTurnOrdinals(messages), [messages]);

  async function exportChat(format: "txt" | "json") {
    if (exporting || busy || versionChanging || deletingMessages || sendingLock.current) return;
    setExporting(true);
    try {
      const snapshot = await readStoryExport(
        user.id,
        { id: character.id, name: character.name },
        storyId,
      );
      if (!snapshot.messages.length) {
        window.alert("Esta conversa ainda não possui mensagens salvas para exportar.");
        return;
      }
      saveStoryExportFile(snapshot, format);
    } catch (exportError) {
      window.alert(
        exportError instanceof Error
          ? exportError.message
          : "Não foi possível exportar a história.",
      );
    } finally {
      setExporting(false);
    }
  }

  async function deletePersistedMessages(options: { all?: boolean; messageId?: string }) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Sessão não encontrada.");

    const response = await fetch(api, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...(storyId ? { storyId } : {}),
        characterId: character.id,
        ...options,
      }),
    });

    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Não foi possível apagar a mensagem.");
    }
  }

  async function clearHistory() {
    if (busy || versionChanging || sendingLock.current) return;
    if (!confirm("Apagar toda a conversa com este personagem?")) return;
    sendingLock.current = true;
    setDeletingMessages(true);
    let deletionConfirmed = false;
    try {
      await deletePersistedMessages({ all: true });
      deletionConfirmed = true;
      const fresh = await qc.fetchQuery(messageQuery);
      setMessages(toPersistedChatMessages(fresh));
      await Promise.all([
        qc.invalidateQueries({ queryKey: versionsKey }),
        qc.invalidateQueries({
          queryKey: [story ? "chat-rail-stories" : "chat-rail-legacy", user.id],
        }),
        qc.invalidateQueries({ queryKey: ["story-notes-anchor", character.id, user.id] }),
        qc.invalidateQueries({ queryKey: ["story-memory", character.id, user.id] }),
      ]);
    } catch (deleteError) {
      if (deletionConfirmed) {
        alert(
          "A exclusão foi confirmada, mas não foi possível atualizar a tela. Recarregue a conversa.",
        );
      } else {
        alert(
          deleteError instanceof Error
            ? deleteError.message
            : "Não foi possível limpar a conversa.",
        );
      }
    } finally {
      setDeletingMessages(false);
      sendingLock.current = false;
    }
  }

  function messageText(message: UIMessage) {
    return (message.parts ?? []).map((part) => (part.type === "text" ? part.text : "")).join("");
  }

  async function deleteFailedMessage() {
    // Dismiss the error only. Never delete a saved message implicitly.
    setErrorHidden(true);
    setGenerationNotice(null);
    await qc.invalidateQueries({ queryKey: messageQuery.queryKey });
  }

  async function retryFailedMessage() {
    // The server feature flag remains disabled until end-to-end tests pass.
    // This handler prepares a retry without appending another user message.
    if (busy || sendingLock.current) return;
    sendingLock.current = true;
    let generationStarted = false;
    try {
      // One server snapshot prevents contradictory latest/history reads.
      // Limit to the latest window instead of requesting the entire story,
      // which can exceed the API row cap on very long narratives.
      const history = await qc.fetchQuery(messageQuery);
      const pending = latestPendingUserTurn(history);
      if (!pending) {
        setErrorHidden(true);
        setGenerationNotice(null);
        alert("Não há mensagem pendente. O histórico foi atualizado.");
        return;
      }
      // Refresh only from persisted data. Do not mutate the SDK chat state
      // immediately before regenerate(): React state updates are asynchronous,
      // and regenerate could otherwise target a stale or unsaved message.
      const lastVisible = messages[messages.length - 1];
      const visibleText = (lastVisible?.parts ?? [])
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("");
      if (
        lastVisible?.id !== pending.id ||
        lastVisible.role !== "user" ||
        visibleText.trim() !== pending.content.trim()
      ) {
        setMessages(toPersistedChatMessages(history));
        alert("O histórico foi sincronizado. Clique novamente para recuperar a resposta.");
        return;
      }
      retryMessageIdRef.current = pending.id;
      pendingClientMessageIdRef.current = crypto.randomUUID();
      setErrorHidden(true);
      setGenerationNotice(null);
      generationStarted = true;
      await regenerate();
    } catch (retryError) {
      generationStarted = false;
      retryMessageIdRef.current = null;
      pendingClientMessageIdRef.current = null;
      await qc.invalidateQueries({ queryKey: messageQuery.queryKey });
      alert(
        retryError instanceof Error ? retryError.message : "Não foi possível recuperar a resposta.",
      );
    } finally {
      // Keep the send lock until useChat finishes or fails the generation.
      // A rejected regenerate() promise must release it here, however.
      if (!generationStarted) sendingLock.current = false;
    }
  }

  function persistedMessageId(message: UIMessage): string | null {
    // Never guess an id from text or occurrence: duplicate messages and
    // partially synchronized chat windows make those guesses destructive.
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(message.id)) return null;
    const saved = stored.find((item) => item.id === message.id);
    return saved &&
      saved.role === message.role &&
      saved.content.trim() === messageText(message).trim()
      ? saved.id
      : null;
  }

  async function deleteIndividualMessage(message: UIMessage) {
    if (busy || versionChanging || sendingLock.current) return;
    if (!confirm("Apagar esta mensagem permanentemente?")) return;
    const databaseId = persistedMessageId(message);
    if (!databaseId) {
      alert(
        "Não foi possível identificar esta mensagem com segurança. Atualize a conversa e tente novamente.",
      );
      return;
    }
    sendingLock.current = true;
    setDeletingMessages(true);
    let deletionConfirmed = false;
    try {
      await deletePersistedMessages({ messageId: databaseId });
      deletionConfirmed = true;
      // No optimistic filter: another tab may have altered linked responses.
      const fresh = await qc.fetchQuery(messageQuery);
      setMessages(toPersistedChatMessages(fresh));
      await Promise.all([
        qc.invalidateQueries({ queryKey: versionsKey }),
        qc.invalidateQueries({
          queryKey: [story ? "chat-rail-stories" : "chat-rail-legacy", user.id],
        }),
        qc.invalidateQueries({ queryKey: ["story-notes-anchor", character.id, user.id] }),
        qc.invalidateQueries({ queryKey: ["story-memory", character.id, user.id] }),
      ]);
    } catch (deleteError) {
      if (deletionConfirmed) {
        alert("A mensagem foi apagada, mas a tela não sincronizou. Atualize a conversa.");
      } else {
        alert(
          deleteError instanceof Error
            ? deleteError.message
            : "Não foi possível apagar a mensagem.",
        );
      }
    } finally {
      setDeletingMessages(false);
      sendingLock.current = false;
    }
  }

  async function regenerateAssistantMessage(message: UIMessage, index: number) {
    if (busy || versionChanging || sendingLock.current) return;
    if (!responseVersionsEnabled) {
      alert("Gerar nova resposta ainda não foi habilitado neste ambiente.");
      return;
    }
    // Versions of historical answers are read-only to avoid rewriting a
    // story after the user has already continued past that answer.
    const id = persistedMessageId(message);
    const latest = stored[stored.length - 1];
    const parent = stored[stored.length - 2];
    if (
      !id ||
      index !== messages.length - 1 ||
      latest?.id !== id ||
      parent?.role !== "user" ||
      latest.reply_to_message_id !== parent.id
    ) {
      alert("Somente a última resposta salva pode ser regenerada. Atualize a conversa.");
      return;
    }
    sendingLock.current = true;
    regenerateIdRef.current = id;
    pendingClientMessageIdRef.current = crypto.randomUUID();
    setErrorHidden(true);
    setGenerationNotice(null);
    try {
      await regenerate();
    } catch (generationError) {
      regenerateIdRef.current = null;
      pendingClientMessageIdRef.current = null;
      try {
        const fresh = await qc.fetchQuery(messageQuery);
        setMessages(toPersistedChatMessages(fresh));
        await qc.invalidateQueries({ queryKey: versionsKey });
      } catch {
        console.warn("hysto_regeneration_reconciliation_failed");
      } finally {
        sendingLock.current = false;
      }
      alert(
        generationError instanceof Error
          ? generationError.message
          : "Não foi possível gerar uma alternativa.",
      );
    }
  }

  async function selectResponseVersion(assistantMessageId: string, versionId: string | null) {
    if (busy || versionChanging || sendingLock.current || !responseVersionsEnabled) return;
    if (stored[stored.length - 1]?.id !== assistantMessageId) {
      alert(
        "Para preservar a cronologia, versões anteriores ficam disponíveis apenas para consulta.",
      );
      return;
    }
    // Synchronous lock covers the brief gap before React renders disabled controls.
    sendingLock.current = true;
    setVersionChanging(true);
    try {
      const { data: selected, error: selectError } = storyId
        ? await supabase.rpc("select_story_response_version", {
            p_story_id: storyId,
            p_assistant_message_id: assistantMessageId,
            p_version_id: versionId!,
          })
        : await supabase.rpc("select_assistant_response_version", {
            p_assistant_message_id: assistantMessageId,
            p_version_id: versionId!,
          });
      if (selectError) throw selectError;
      if (!selected)
        throw new Error(
          "A história avançou ou uma geração está em andamento. Atualize a conversa.",
        );
      await Promise.all([
        qc.invalidateQueries({ queryKey: versionsKey }),
        qc.invalidateQueries({ queryKey: ["story-memory", character.id, user.id] }),
      ]);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Não foi possível selecionar esta versão.");
    } finally {
      setVersionChanging(false);
      sendingLock.current = false;
    }
  }

  async function generateFromExistingUser(_message: UIMessage) {
    // Retry always rechecks the latest persisted turn server-side.
    await retryFailedMessage();
  }

  return (
    <TooltipProvider>
      <Dialog
        open={versionViewerMessageId !== null}
        onOpenChange={(open) => {
          if (!open) setVersionViewerMessageId(null);
        }}
      >
        <DialogContent className="editorial-profile-dialog editorial-aux-dialog max-h-[90dvh] w-[calc(100%_-_1.25rem)] overflow-y-auto rounded-xl">
          <DialogTitle className="pr-12 font-display text-2xl">Versões da resposta</DialogTitle>
          <DialogDescription>
            Versões antigas estão disponíveis para consulta. A continuidade permanece vinculada à
            versão escolhida quando a conversa avançou.
          </DialogDescription>
          {versionViewerMessageId && (
            <div className="space-y-3">
              {viewedVersionsLoading && <EditorialLoading>Carregando versões...</EditorialLoading>}
              {viewedVersionsError && (
                <p role="alert" className="text-sm text-destructive">
                  {viewedVersionsError.message}
                </p>
              )}
              {viewedVersions?.map((item, index) => (
                <div key={item.id} className="rounded-xl border border-border p-3">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">
                    Versão {index + 1}
                    {item.selected ? " · Escolhida" : ""}
                  </p>
                  <div className="whitespace-pre-wrap break-words text-sm">
                    {visibleNarrativeText(
                      item.content,
                      showThoughts && !absentByMessage.has(versionViewerMessageId ?? ""),
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={historyDialog}
        onOpenChange={(open) => {
          setHistoryDialog(open);
          if (!open) {
            historyRequestIdRef.current += 1;
            setHistoryLoading(false);
            setHistoryJumpLoading(false);
          }
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            if (jumpClosingRef.current) {
              event.preventDefault();
              jumpClosingRef.current = false;
            }
          }}
          className="editorial-profile-dialog editorial-aux-dialog flex h-[85dvh] max-h-[760px] w-[calc(100%_-_1.25rem)] max-w-2xl flex-col overflow-hidden rounded-xl"
        >
          <DialogTitle className="pr-12 font-display text-2xl">
            Histórico desde o início
          </DialogTitle>
          <DialogDescription>
            Consulte ou busque mensagens em todo o histórico desta conversa, inclusive a versão
            selecionada de cada resposta.
          </DialogDescription>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setHistorySearch(historySearchInput.trim());
              setHistoryRows([]);
              void loadHistoryPage(0, historySearchInput.trim());
            }}
          >
            <Input
              aria-label="Buscar no histórico"
              className="min-w-0 flex-1"
              placeholder="Buscar no histórico…"
              value={historySearchInput}
              onChange={(e) => setHistorySearchInput(e.target.value)}
              maxLength={200}
            />
            <Button type="submit" variant="outline" disabled={historyJumpLoading}>
              <Search className="size-4" /> Buscar
            </Button>
            {historySearch && (
              <Button
                type="button"
                variant="ghost"
                disabled={historyJumpLoading}
                onClick={() => {
                  setHistorySearch("");
                  setHistorySearchInput("");
                  setHistoryRows([]);
                  void loadHistoryPage(0, "");
                }}
              >
                Limpar
              </Button>
            )}
          </form>
          <div
            ref={historyScrollRef}
            className="editorial-scroll min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain py-2"
          >
            {historyLoading && <EditorialLoading>Carregando mensagens...</EditorialLoading>}
            {historyError && <p className="text-sm text-destructive">{historyError}</p>}
            {!historyLoading && !historyError && historyRows.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {historySearch ? "Nenhuma mensagem encontrada." : "Nenhuma mensagem nesta página."}
              </p>
            )}
            {historyJumpLoading && <EditorialLoading>Localizando mensagem...</EditorialLoading>}
            {!historyLoading &&
              historyRows.map((message) => (
                <div
                  key={message.id}
                  className="rounded-xl border border-border/60 transition hover:border-primary/70"
                >
                  <button
                    type="button"
                    disabled={historyLoading || historyJumpLoading}
                    onClick={() => void goToHistoryMessage(message)}
                    className="block w-full rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                  >
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {message.role === "user" ? activePersona?.name || "Você" : character.name}
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                        Ir para mensagem <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </span>
                    </div>
                    <span className="block whitespace-pre-wrap break-words text-sm leading-relaxed">
                      <HistoryHighlight text={historyText(message)} query={historySearch} />
                    </span>
                  </button>
                  {responseVersionsEnabled && message.role === "assistant" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mx-3 mb-3"
                      disabled={historyJumpLoading || historyLoading}
                      onClick={() => {
                        setHistoryDialog(false);
                        setVersionViewerMessageId(message.id);
                      }}
                    >
                      Consultar versões desta resposta
                    </Button>
                  )}
                </div>
              ))}
          </div>
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={historyLoading || historyJumpLoading || historyPage === 0}
              onClick={() => void loadHistoryPage(historyPage - 1)}
            >
              Anterior
            </Button>
            <span className="text-xs text-muted-foreground">Página {historyPage + 1}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={historyLoading || historyJumpLoading || !historyHasMore}
              onClick={() => void loadHistoryPage(historyPage + 1)}
            >
              Próxima
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <StoryMemoryDialog
        selectedMessage={memorySelectedMessage}
        onSelectionConsumed={() => setMemorySelectedMessage(null)}
        open={storyMemoryDialog}
        onOpenChange={setStoryMemoryDialog}
        characterId={character.id}
        {...(storyId ? { storyId } : {})}
        userId={user.id}
        latestSavedMessageId={stored[stored.length - 1]?.id ?? null}
        latestSavedRole={stored[stored.length - 1]?.role ?? null}
        responseVersionsEnabled={responseVersionsEnabled}
      />
      <Dialog open={personaDialog} onOpenChange={setPersonaDialog}>
        <DialogContent className="editorial-profile-dialog editorial-aux-dialog max-h-[90dvh] w-[calc(100%_-_1.25rem)] overflow-y-auto rounded-xl">
          <DialogTitle className="pr-12 font-display text-2xl">
            {editingPersonaId ? "Editar persona" : "Criar persona"}
          </DialogTitle>
          <DialogDescription>
            Descreva sua protagonista. A IA não poderá controlar as ações dela.
          </DialogDescription>
          <label className="editorial-form-section block space-y-2 text-sm">
            Nome
            <Input
              className="bg-background"
              maxLength={80}
              value={personaName}
              onChange={(e) => setPersonaName(e.target.value)}
              placeholder="Nome da persona"
            />
          </label>
          <label className="editorial-form-section block space-y-2 text-sm">
            Descrição e características
            <Textarea
              className="bg-background"
              maxLength={6000}
              rows={7}
              value={personaDescription}
              onChange={(e) => setPersonaDescription(e.target.value)}
              placeholder="Aparência, personalidade, história, relações e informações importantes..."
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {editingPersonaId ? (
              <Button
                variant="ghost"
                className="text-destructive"
                disabled={personaSaving}
                onClick={() => void deletePersona()}
              >
                <Trash2 className="size-4" /> Excluir
              </Button>
            ) : (
              <span />
            )}
            <Button
              className="editorial-action"
              disabled={!personaName.trim() || personaSaving}
              onClick={() => void savePersona()}
            >
              {personaSaving ? "Salvando..." : "Salvar persona"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background">
        <header className="editorial-chat-header relative z-20 shrink-0 border-b border-border/70">
          <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-2 py-3 sm:gap-3 sm:px-6 md:pb-4 md:pt-7">
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="size-10 shrink-0 rounded-md"
              aria-label={story ? "Voltar à biblioteca de histórias" : "Voltar ao catálogo"}
            >
              {story ? (
                <Link to="/library/$characterId" params={{ characterId: character.id }}>
                  <ChevronLeft />
                </Link>
              ) : (
                <Link to="/dashboard">
                  <ChevronLeft />
                </Link>
              )}
            </Button>
            <button
              type="button"
              onClick={() => setOpenInfo(true)}
              className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title={`Abrir cartão de ${character.name}`}
              aria-label={`Abrir cartão de ${character.name}`}
            >
              <Avatar character={character} image={image} className="size-11 text-xl md:size-14" />
            </button>
            <div className="min-w-0 flex-1">
              <h1
                title={story?.title || character.name}
                className="truncate font-display text-lg leading-tight sm:text-2xl md:text-3xl"
              >
                {story?.title || character.name}
              </h1>
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground sm:text-sm">
                {story && <span className="truncate">{character.name}</span>}
                <span className="flex min-w-0 items-center gap-1">
                  <UserRound className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {activePersona ? `Persona: ${activePersona.name}` : "Sem persona"}
                  </span>
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className={archiveRows ? "size-10" : "hidden size-10 sm:inline-flex"}
                  onClick={openHistory}
                  aria-label="Buscar no histórico"
                  title="Buscar no histórico"
                >
                  <Search className="size-4" />
                </Button>
              </>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 border-border/80 bg-background/50"
                onClick={() => setRailOpen(!railOpen)}
                aria-label="Conversas recentes"
                aria-expanded={railOpen}
                title="Conversas recentes"
              >
                <MessageCircleMore className="size-5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                className="size-10 border-border/80 bg-background/50 lg:w-auto lg:px-3"
                onClick={() => openConversationMenu("settings")}
                disabled={!chatReady}
                aria-label="Abrir configurações da conversa"
                title="Configurações da conversa"
              >
                <Settings2 className="size-5" />
                <span className="hidden lg:inline">Configurações</span>
              </Button>
            </div>
          </div>
          {railOpen && (
            <div className="mx-auto max-w-5xl px-3 pb-3 sm:px-6">
              <ChatRail userId={user.id} horizontal />
            </div>
          )}
          <div
            aria-hidden="true"
            className="editorial-chat-divider absolute inset-x-4 bottom-0 sm:inset-x-8"
          >
            ✦
          </div>
        </header>

        {archiveRows ? (
          <>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card/80 px-4 py-2">
              <span className="text-xs text-muted-foreground">
                Trecho do histórico · somente leitura
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={openHistory}>
                  <Search className="size-4" /> Voltar à busca
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={returnToRecent}>
                  Voltar às mensagens recentes
                </Button>
              </div>
            </div>
            <div
              ref={archiveScrollRef}
              className="editorial-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain"
              role="log"
              aria-label="Trecho do histórico"
            >
              <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-3 pb-8 pt-5 sm:gap-7 sm:px-7 sm:py-8">
                {archiveRows.map((row) => (
                  <div
                    key={row.id}
                    data-chat-message={row.id}
                    tabIndex={-1}
                    className={historyJump?.id === row.id ? "editorial-history-target" : undefined}
                  >
                    <Bubble
                      character={character}
                      portraitSrc={image}
                      personaName={activePersona?.name}
                      personaPortrait={personaPortrait}
                      role={row.role}
                      text={row.content}
                      showThoughts={showThoughts && !absentByMessage.has(row.id)}
                    />
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}
        <Conversation
          contextRef={conversationContext}
          className={`relative z-10 min-h-0 ${archiveRows ? "hidden" : ""}`}
          inert={Boolean(archiveRows)}
        >
          <ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-3 pb-6 pt-5 sm:gap-7 sm:px-7 sm:py-8">
            {character.opening_scene && (
              <Bubble
                character={character}
                portraitSrc={image}
                role="assistant"
                text={character.opening_scene}
                showThoughts={showThoughts}
              />
            )}
            {visibleMessageStart === 0 && stored.length >= 100 && (
              <div className="pb-2 text-center">
                <p className="mb-2 text-xs text-muted-foreground">
                  A tela carrega somente as mensagens mais recentes; consulte todas as páginas no
                  histórico.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={openHistory}>
                  Consultar histórico completo
                </Button>
              </div>
            )}
            {versionsLoadError && (
              <div role="alert" className="rounded-xl border p-3 text-sm">
                Não foi possível consultar as versões selecionadas. As respostas originais podem
                estar visíveis.{" "}
                <Button variant="outline" size="sm" onClick={() => void refreshVersions()}>
                  Tentar novamente
                </Button>
              </div>
            )}
            {visibleMessageStart > 0 && (
              <div className="py-2 text-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setVisibleCount((count) => count + 15)}
                >
                  Carregar 15 mensagens anteriores ({visibleMessageStart} disponíveis)
                </Button>
              </div>
            )}
            {visibleMessages.map((message, visibleIndex) => {
              const index = visibleMessageStart + visibleIndex;
              const isLatestMessage = index === messages.length - 1;
              const canManageAssistant = message.role === "assistant";
              const overview = versionsByMessage.get(message.id);
              const versions = overview?.version_ids ?? [];
              const versionCount = overview?.version_count ?? 0;
              const shownText = overview?.selected_content ?? messageText(message);
              const selectedIndex = overview?.selected_id
                ? versions.indexOf(overview.selected_id) + 1
                : 0;
              const savedMessage = persistedById.get(message.id);
              const newestSaved = stored[stored.length - 1];
              const precedingSaved = stored[stored.length - 2];
              const canGenerateNewVersion =
                responseVersionsEnabled &&
                newestSaved?.id === message.id &&
                precedingSaved?.role === "user" &&
                newestSaved.reply_to_message_id === precedingSaved.id;
              const unavailableReason = !responseVersionsEnabled
                ? "A funcionalidade ainda não está ativa nesta prévia."
                : !newestSaved || newestSaved.id !== message.id
                  ? "Aguarde a sincronização da última resposta."
                  : "Esta resposta não tem um vínculo de geração confirmado. Gere uma nova resposta em uma conversa de teste.";
              const canGenerateFromUser =
                recoveryEnabled &&
                message.role === "user" &&
                isLatestMessage &&
                !error &&
                !busy &&
                savedMessage?.role === "user" &&
                savedMessage.content.trim() === messageText(message).trim();

              return (
                <div
                  key={message.id}
                  tabIndex={-1}
                  className={`group/message ${historyJump?.id === message.id ? "editorial-history-target" : ""}`}
                  data-chat-message={message.id}
                >
                  <Bubble
                    character={character}
                    portraitSrc={image}
                    role={message.role}
                    showThoughts={showThoughts && !absentByMessage.has(message.id)}
                    personaName={activePersona?.name}
                    personaPortrait={personaPortrait}
                    text={shownText}
                  />
                  {
                    <div
                      className={`mt-1 flex flex-wrap items-center gap-1 ${message.role === "user" ? "justify-end" : "justify-start pl-11 sm:pl-14"}`}
                    >
                      {canManageAssistant &&
                        versionCount > 0 &&
                        (isLatestMessage &&
                        stored[stored.length - 1]?.id === message.id &&
                        versions.length === versionCount ? (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-9 rounded-md"
                              aria-label="Versão anterior"
                              disabled={
                                busy || versionChanging || deletingMessages || selectedIndex === 0
                              }
                              onClick={() =>
                                void selectResponseVersion(
                                  message.id,
                                  selectedIndex <= 1 ? null : versions[selectedIndex - 2]!,
                                )
                              }
                            >
                              <ChevronLeft className="size-3.5" />
                            </Button>
                            <span className="tabular-nums">
                              {selectedIndex + 1}/{versions.length + 1}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-9 rounded-md"
                              aria-label="Próxima versão"
                              disabled={
                                busy ||
                                versionChanging ||
                                deletingMessages ||
                                selectedIndex >= versions.length
                              }
                              onClick={() =>
                                void selectResponseVersion(message.id, versions[selectedIndex]!)
                              }
                            >
                              <ChevronRight className="size-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 rounded-full px-2.5 text-xs"
                            onClick={() => setVersionViewerMessageId(message.id)}
                          >
                            Ver {versionCount + 1} versões
                          </Button>
                        ))}
                      {canManageAssistant && isLatestMessage && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="inline-flex">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={
                                  busy ||
                                  versionChanging ||
                                  deletingMessages ||
                                  !canGenerateNewVersion
                                }
                                onClick={() => void regenerateAssistantMessage(message, index)}
                                className="h-9 rounded-md px-2 text-xs text-muted-foreground transition hover:text-foreground"
                                aria-label="Gerar nova resposta"
                                title="Gerar nova resposta"
                              >
                                <RotateCcw className="size-3.5" />
                                <span className="hidden sm:inline">Gerar nova resposta</span>
                              </Button>
                            </span>
                          </TooltipTrigger>
                          {!canGenerateNewVersion && (
                            <TooltipContent>{unavailableReason}</TooltipContent>
                          )}
                        </Tooltip>
                      )}
                      {savedMessage?.role === message.role && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy || versionChanging || deletingMessages}
                          className="h-9 rounded-md px-2 text-xs text-muted-foreground"
                          aria-label="Guardar na memória"
                          title="Guardar na memória"
                          onClick={(event) => {
                            // A selection is copied only if it belongs to this
                            // exact message. No whole conversation is stored.
                            const selection = window.getSelection();
                            const node = selection?.anchorNode;
                            const container = event.currentTarget.closest("[data-chat-message]");
                            const excerpt =
                              node && container?.contains(node)
                                ? (selection?.toString().trim() ?? "")
                                : "";
                            setMemorySelectedMessage({ id: message.id, text: excerpt });
                            setStoryMemoryDialog(true);
                          }}
                        >
                          <Brain className="size-4" />
                          <span className="hidden sm:inline">Guardar na memória</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy || versionChanging || deletingMessages}
                        onClick={() => void deleteIndividualMessage(message)}
                        className="h-9 rounded-md px-2 text-xs text-muted-foreground transition hover:text-destructive"
                        aria-label="Apagar mensagem"
                        title="Apagar mensagem"
                      >
                        <Trash2 className="size-3.5" />
                        <span className="hidden sm:inline">Apagar</span>
                      </Button>
                    </div>
                  }
                  {message.role === "assistant" &&
                    savedMessage?.role === "assistant" &&
                    !busy &&
                    shouldSuggestVisual(
                      shownText,
                      assistantOrdinals[index] ?? 0,
                      visualMode,
                      visualFrequency,
                    ) && (
                      <VisualMomentCard
                        onImage={() =>
                          openVisual("image", {
                            id: message.id,
                            role: "assistant",
                            text: shownText,
                          })
                        }
                        onVideo={() =>
                          openVisual("video", {
                            id: message.id,
                            role: "assistant",
                            text: shownText,
                          })
                        }
                        allowVideo={visualMode === "image-video"}
                      />
                    )}
                  {canGenerateFromUser && (
                    <div className="mt-1 flex justify-end px-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => void generateFromExistingUser(message)}
                        className="h-8 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <RotateCcw className="size-3.5" />
                        Gerar resposta
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
            {status === "submitted" && (
              <Shimmer className="pl-2 text-sm">{`${character.name} está escrevendo...`}</Shimmer>
            )}
            {generationNotice && !busy && (
              <div
                role="status"
                className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm text-muted-foreground"
              >
                <div className="flex items-start justify-between gap-3">
                  <p>{generationNotice}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0"
                    aria-label="Dispensar aviso de geração"
                    onClick={() => setGenerationNotice(null)}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </div>
            )}
            {error && !errorHidden && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <p>{readableChatError}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {stored[stored.length - 1]?.role === "user" && recoveryEnabled ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void retryFailedMessage()}
                      className="h-8 rounded-full border-destructive/30 bg-background/60 text-xs text-foreground"
                    >
                      <RotateCcw className="size-3.5" />
                      Recuperar resposta
                    </Button>
                  ) : stored[stored.length - 1]?.role === "user" ? (
                    <p className="text-xs text-muted-foreground">
                      A mensagem foi preservada, mas a recuperação automática ainda não está
                      habilitada neste ambiente. Não envie novamente sem verificar o histórico.
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Não há mensagem pendente para recuperar.
                      {responseVersionsEnabled && stored[stored.length - 1]?.role === "assistant"
                        ? " Para tentar outra versão, use “Gerar nova resposta” na última mensagem."
                        : " Verifique o histórico antes de enviar novamente."}
                    </p>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => void deleteFailedMessage()}
                    className="h-8 rounded-full text-xs text-destructive hover:text-destructive"
                  >
                    <X className="size-3.5" />
                    Dispensar aviso
                  </Button>
                </div>
              </div>
            )}
          </ConversationContent>
          <ConversationScrollButton aria-label="Ir para a última mensagem" />
        </Conversation>

        <footer
          inert={Boolean(archiveRows)}
          className={`relative z-20 shrink-0 border-t border-border/70 bg-background px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-6 sm:py-3 ${archiveRows ? "hidden" : ""}`}
        >
          <div className="mx-auto max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                className="editorial-action h-10 rounded-md px-2.5 text-xs"
                disabled={
                  !chatReady ||
                  busy ||
                  deletingMessages ||
                  versionChanging ||
                  !!unconfirmedTurn ||
                  !!input.trim() ||
                  stored.at(-1)?.role === "user"
                }
                onClick={() => sendOnce(commandMarker("continue"))}
                title={
                  input.trim()
                    ? "Envie ou apague seu rascunho antes de continuar"
                    : "Continuar a cena atual"
                }
              >
                <Play className="size-4" /> Continuar
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 rounded-md px-2.5 text-xs"
                onClick={formatThought}
                aria-label="Inserir pensamento"
                title="Marcar pensamento privado"
              >
                <Brain className="size-4" />
                <span className="hidden sm:inline">Pensamento</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 sm:hidden"
                onClick={openHistory}
                aria-label="Buscar no histórico"
                title="Buscar no histórico"
              >
                <Search className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setStoryMemoryDialog(true)}
                className="h-10 rounded-md border-border/80 bg-card px-2.5 text-xs sm:px-3"
                aria-label="Memória da história"
                title="Memória da história"
              >
                <BookMarked className="size-4" />
                <span>Memória</span>
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                title="Preparar imagem da última cena"
                aria-label="Preparar imagem da última cena"
                disabled={busy || deletingMessages || versionChanging}
                onClick={() => {
                  const anchor = [...stored].reverse().find((m) => m.role === "assistant");
                  openVisual(
                    "image",
                    anchor
                      ? {
                          id: anchor.id,
                          role: "assistant",
                          text:
                            versionsByMessage.get(anchor.id)?.selected_content ?? anchor.content,
                        }
                      : null,
                  );
                }}
                className="size-10 shrink-0 rounded-md border-border/80 bg-card"
              >
                <ImageIcon className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                title="Preparar vídeo da última cena"
                aria-label="Preparar vídeo da última cena"
                disabled={busy || deletingMessages || versionChanging}
                onClick={() => {
                  const anchor = [...stored].reverse().find((m) => m.role === "assistant");
                  openVisual(
                    "video",
                    anchor
                      ? {
                          id: anchor.id,
                          role: "assistant",
                          text:
                            versionsByMessage.get(anchor.id)?.selected_content ?? anchor.content,
                        }
                      : null,
                  );
                }}
                className="size-10 shrink-0 rounded-md border-border/80 bg-card"
              >
                <Film className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openConversationMenu("guide")}
                className="h-10 rounded-md border-border/80 bg-card px-2.5 text-xs font-medium sm:px-3"
                aria-label="Guie a sua história"
                title="Guie a sua história"
              >
                <BookOpen className="size-4 shrink-0" /> <span className="sm:hidden">Guia</span>
                <span className="hidden sm:inline">Guie a sua história</span>
              </Button>
            </div>
            {personaLoadError && (
              <p role="alert" className="text-xs text-destructive">
                Não foi possível carregar suas personas. Atualize a página para tentar novamente; o
                envio foi bloqueado para manter a identidade da conversa.
              </p>
            )}
            {syncState === "local" && (
              <p className="text-xs text-muted-foreground" role="status">
                Preferências salvas neste navegador; sincronização indisponível.
              </p>
            )}
            {unconfirmedTurn && !busy && (
              <div className="max-h-[30dvh] space-y-2 overflow-y-auto rounded-lg border border-border bg-card p-3 text-xs">
                <p className="font-medium">Envio aguardando confirmação</p>
                <p className="text-muted-foreground">
                  Sua mensagem foi mantida neste navegador. Verifique se foi registrada antes de
                  continuar.
                </p>
                {turnCheckError && <p role="status">{turnCheckError}</p>}
                <details>
                  <summary>Ver texto preservado</summary>
                  <p className="max-h-24 overflow-auto whitespace-pre-wrap mt-1">
                    {unconfirmedTurn.text}
                  </p>
                </details>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={checkingTurn}
                    onClick={() => void checkUnconfirmed()}
                  >
                    Verificar histórico
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={checkingTurn}
                    onClick={() => sendOnce(unconfirmedTurn.text, unconfirmedTurn)}
                  >
                    Repetir mesmo envio
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={checkingTurn}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Descartar apenas a cópia local? Esta ação não exclui mensagens do servidor.",
                        )
                      ) {
                        clearPendingTurn(chatStorage, user.id, conversationId, unconfirmedTurn.id);
                        setUnconfirmedTurn(null);
                      }
                    }}
                  >
                    Descartar cópia
                  </Button>
                </div>
              </div>
            )}
            <PromptInput
              className="relative rounded-xl border-input bg-card shadow-none"
              onSubmit={(message) => {
                const text = message.text; // Keep the author's original paragraph breaks.
                if (
                  !chatReady ||
                  !text.trim() ||
                  busy ||
                  versionChanging ||
                  sendingLock.current ||
                  unconfirmedTurn ||
                  readPendingTurn(chatStorage, user.id, conversationId)
                )
                  return;
                if (text.length > 50000) {
                  window.alert(
                    "A mensagem excede 50 mil caracteres. Divida o texto antes de enviar.",
                  );
                  return;
                }
                setInput("");
                sendOnce(text);
              }}
            >
              <PromptInputTextarea
                ref={composerRef}
                autoFocus={false}
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Escreva sua mensagem..."
                className="min-h-12 max-h-[24dvh] overflow-y-auto py-3 pl-3 pr-2 text-base leading-6"
                aria-label="Escreva sua mensagem"
              />
              <PromptInputSubmit
                status={status}
                onStop={stopAndReconcile}
                disabled={
                  !chatReady ||
                  versionChanging ||
                  deletingMessages ||
                  (!busy && (!input.trim() || Boolean(unconfirmedTurn)))
                }
                className="editorial-action mr-1.5 size-10 shrink-0 self-center rounded-lg"
                aria-label={
                  status === "submitted" || status === "streaming"
                    ? "Interromper resposta"
                    : "Enviar mensagem"
                }
              >
                {status === "submitted" || status === "streaming" ? undefined : (
                  <Send className="size-5" />
                )}
              </PromptInputSubmit>
            </PromptInput>
          </div>
        </footer>

        <ConversationMenu
          open={conversationMenuOpen}
          tab={conversationMenuTab}
          onTabChange={setConversationMenuTab}
          onOpenChange={setConversationMenuOpen}
          character={character}
          portraitSrc={image}
          personas={personas}
          personaId={personaId}
          onPersonaChange={selectPersona}
          onEditPersona={() => openPersonaEditor(personas.find((p) => p.id === personaId))}
          aiProvider={aiProvider}
          providerLabels={AI_PROVIDER_LABELS}
          onProviderChange={(value) => changeAiProvider(value as AiProvider)}
          knowledgeMode={knowledgeMode}
          knowledgeModeLabels={CHARACTER_KNOWLEDGE_LABELS}
          onKnowledgeModeChange={changeKnowledgeMode}
          supportingCastMode={supportingCastMode}
          onSupportingCastChange={changeSupportingCast}
          showThoughts={showThoughts}
          onThoughtsChange={changeThoughts}
          busy={busy}
          blocked={!chatReady || versionChanging || deletingMessages || Boolean(archiveRows)}
          exporting={exporting}
          onCommand={(id) => {
            if (archiveRows) return;
            if (id === "continue" && input.trim()) {
              window.alert("Envie ou apague o rascunho antes de continuar.");
              return;
            }
            sendOnce(commandMarker(id));
          }}
          onShowCharacter={() => setOpenInfo(true)}
          onShowHistory={openHistory}
          onShowMemory={() => setStoryMemoryDialog(true)}
          onExport={(format) => {
            void exportChat(format);
          }}
          canEditCharacter={character.user_id === user.id}
          onEditCharacter={() => {
            void navigate({ to: "/characters/$id/edit", params: { id: character.id } });
          }}
          onClearHistory={() => {
            void clearHistory();
          }}
          visualMode={visualMode}
          onVisualModeChange={(value) => updatePreferences({ visualMode: value })}
          visualFrequency={visualFrequency}
          onVisualFrequencyChange={(value) => updatePreferences({ visualFrequency: value })}
        />
        <VisualCaptureDialog
          open={visualOpen}
          onOpenChange={setVisualOpen}
          type={visualType}
          anchor={visualAnchor}
          characterName={character.name}
          characterId={character.id}
          {...(storyId ? { storyId } : {})}
        />
        <CharacterDialog
          character={character}
          open={openInfo}
          onOpenChange={setOpenInfo}
          showThoughts={showThoughts}
          onThoughtsChange={changeThoughts}
        />
      </div>
    </TooltipProvider>
  );
}

function CharacterDialog({
  character,
  open,
  onOpenChange,
  showThoughts,
  onThoughtsChange,
}: {
  character: Character;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showThoughts: boolean;
  onThoughtsChange: (value: boolean) => void;
}) {
  const image = useCharacterImage(character);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="editorial-profile-dialog editorial-dossier flex w-[calc(100%_-_1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-xl p-0">
        <div className="editorial-dossier-scroll">
          <DossierPortrait src={image} fallback={character.avatar} />
          <div className="editorial-dossier-heading">
            <DialogTitle className="break-words font-display text-3xl leading-tight sm:text-4xl">
              {character.name}
            </DialogTitle>
            <DossierRule />
            <DialogDescription className="sr-only">
              Cartão e preferências de {character.name}
            </DialogDescription>
          </div>
          <div className="space-y-0 px-5">
            {(character.gender || character.tags.length > 0) && (
              <div className="flex flex-wrap gap-2 pb-4 pt-1">
                {[character.gender, ...character.tags].filter(Boolean).map((tag, index) => (
                  <span
                    key={`${tag}-${index}`}
                    className="rounded-full border border-input bg-secondary/60 px-3 py-1 text-xs"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {[
              { icon: BookOpen, label: "Sobre o personagem", value: character.description },
              { icon: Film, label: "Cena de abertura", value: character.opening_scene },
            ]
              .filter(({ value }) => Boolean(value))
              .map(({ icon: Icon, label, value }) => (
                <DossierSection key={label} icon={Icon} label={label} value={value} />
              ))}
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-t border-border/80 py-4">
              <Brain className="size-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="font-display text-lg leading-tight">Pensamentos do personagem</p>
                <p className="text-xs text-muted-foreground">Mostrar emoções internas</p>
              </div>
              <Switch
                checked={showThoughts}
                onCheckedChange={onThoughtsChange}
                aria-label="Mostrar pensamentos"
              />
            </div>
          </div>
        </div>
        <div className="editorial-dossier-footer">
          <Button
            type="button"
            size="lg"
            className="editorial-action h-12 w-full"
            onClick={() => onOpenChange(false)}
          >
            <BookOpen className="size-5" /> Voltar à história
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const Bubble = memo(function Bubble({
  character,
  portraitSrc,
  personaName,
  personaPortrait,
  role,
  text,
  showThoughts,
}: {
  character: Character;
  portraitSrc: string;
  personaName?: string | undefined;
  personaPortrait?: string;
  role: string;
  text: string;
  showThoughts: boolean;
}) {
  if (role === "user") {
    const command = parseCommand(text);
    if (command)
      return (
        <div className="flex justify-center">
          <span className="rounded-full border border-primary/40 bg-chat-glass px-4 py-1.5 text-xs text-primary">
            {command.icon} <span data-history-text>{command.label}</span>
          </span>
        </div>
      );
    return (
      <div className="editorial-user-message ml-auto w-fit min-w-0 max-w-[94%] rounded-xl border border-primary/65 px-4 py-3 sm:max-w-[86%] sm:px-5">
        <div className="mb-1 flex items-center gap-2 font-display text-base font-semibold">
          {personaPortrait ? (
            <img
              src={personaPortrait}
              alt=""
              referrerPolicy="no-referrer"
              className="size-9 rounded-full border border-primary/50 object-cover object-top"
            />
          ) : (
            <UserRound className="size-5 text-primary" aria-hidden="true" />
          )}
          {personaName || "Você"}
        </div>
        {(/\[\s*pensamento\s*\]|<thought>/i.test(text)
          ? parseNarrativeSegments(text)
          : [{ type: "body", text }]
        ).map((segment, index) =>
          segment.type === "thought" ? (
            <div
              key={index}
              className="editorial-narrative my-1 whitespace-pre-wrap break-words rounded-r-md border-l-2 border-primary/60 bg-primary/5 px-3 py-2 italic"
              role="note"
              data-history-text
              aria-label="Pensamento privado da persona"
            >
              {segment.text}
            </div>
          ) : (
            <div
              key={index}
              data-history-text
              className="editorial-narrative whitespace-pre-wrap break-words"
            >
              {segment.text}
            </div>
          ),
        )}
      </div>
    );
  }
  const segments = sceneThoughtSegments(character.name, text);
  return (
    <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
      <Avatar character={character} image={portraitSrc} className="size-9 text-lg sm:size-11" />
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="mb-1 font-display text-lg font-semibold">{character.name}</p>
        <div className="flex min-w-0 flex-col gap-3">
          {segments.map((segment, index) =>
            segment.type === "thought" ? (
              showThoughts && (
                <div
                  key={`${segment.type}-${index}`}
                  role="note"
                  data-history-text
                  aria-label="Pensamento do personagem"
                  className="editorial-narrative my-1 min-w-0 whitespace-pre-wrap break-words rounded-r-lg border-l-2 border-primary/60 bg-primary/5 px-3 py-2 italic text-muted-foreground"
                >
                  {segment.text}
                </div>
              )
            ) : (
              <div key={`${segment.type}-${index}`} data-history-text className="min-w-0">
                <MessageResponse className="editorial-narrative prose-chat min-w-0 whitespace-pre-wrap break-words">
                  {segment.text}
                </MessageResponse>
              </div>
            ),
          )}
        </div>
      </div>
    </div>
  );
});
