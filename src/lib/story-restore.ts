import type { Json } from "@/integrations/supabase/types";
import { isUuid } from "@/lib/chat-validation";
export const MAX_RESTORE_FILE_BYTES = 10_000_000;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Local preflight only. The transactional RPC independently validates all references. */
export function inspectStoryExport(value: unknown, characterId: string) {
  const data = record(value);
  if (
    !data ||
    !["hysto-story-export-v1", "hysto-story-export-v2"].includes(String(data["schema"]))
  ) {
    throw new Error("Selecione um arquivo JSON exportado pelo Hysto.");
  }
  if (!isUuid(characterId) || record(data["character"])?.["id"] !== characterId) {
    throw new Error("O arquivo pertence a outro personagem. Abra a biblioteca correspondente.");
  }
  const { messages, assistant_versions: versions, curated_notes: notes } = data;
  if (
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > 10_000 ||
    !Array.isArray(versions) ||
    versions.length > 10_000 ||
    !Array.isArray(notes) ||
    notes.length > 24
  ) {
    throw new Error(
      "Arquivo inválido ou acima do limite de importação (10.000 mensagens, 10.000 versões e 24 notas).",
    );
  }
  const rawTitle = record(data["story"])?.["title"];
  const title =
    (typeof rawTitle === "string" && rawTitle.trim() ? rawTitle.trim().slice(0, 80) : "História") +
    " (importada)";
  return {
    title,
    counts: { messages: messages.length, versions: versions.length, notes: notes.length },
    snapshot: data as Json,
  };
}
