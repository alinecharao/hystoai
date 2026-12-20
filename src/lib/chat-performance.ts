import type { PersistedMessageSnapshot } from "@/lib/chat-reconciliation";

export type VersionOverview = {
  assistant_message_id: string;
  version_count: number;
  selected_id: string | null;
  selected_content: string | null;
  version_ids: string[];
};
export const EMPTY_OVERVIEW: readonly VersionOverview[] = [];
export function indexVersionOverview(rows: readonly VersionOverview[]) {
  return new Map(rows.map((row) => [row.assistant_message_id, row]));
}
/** Prefix ordinal of all assistant turns, including messages outside the visible window. */
export function assistantTurnOrdinals(messages: readonly { role: string }[]): number[] {
  let count = 0;
  return messages.map((message) => {
    if (message.role === "assistant") count++;
    return count;
  });
}
/** Exact comparison without constructing an enormous concatenated string on every token. */
export function samePersistedRows(
  a: readonly PersistedMessageSnapshot[],
  b: readonly PersistedMessageSnapshot[],
): boolean {
  return (
    a === b ||
    (a.length === b.length &&
      a.every(
        (row, i) => row.id === b[i]?.id && row.role === b[i]?.role && row.content === b[i]?.content,
      ))
  );
}

/** Compatibility for pre-migration databases, using the old fully scoped read. */
export function summarizeVersionRows(
  rows: readonly {
    id: string;
    assistant_message_id: string;
    content: string;
    is_selected: boolean;
  }[],
  latestId: string | null,
): VersionOverview[] {
  const grouped = new Map<string, VersionOverview>();
  for (const row of rows) {
    let item = grouped.get(row.assistant_message_id);
    if (!item) {
      item = {
        assistant_message_id: row.assistant_message_id,
        version_count: 0,
        selected_id: null,
        selected_content: null,
        version_ids: [],
      };
      grouped.set(row.assistant_message_id, item);
    }
    item.version_count++;
    if (row.assistant_message_id === latestId) item.version_ids.push(row.id);
    if (row.is_selected) {
      item.selected_id = row.id;
      item.selected_content = row.content;
    }
  }
  return [...grouped.values()];
}
