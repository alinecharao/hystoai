import {
  normalizeThoughtMarkers,
  parseNarrativeSegments,
  stripPrivateNarrativeBlocks,
} from "@/lib/narrative-segments";

/**
 * Repair explicitly identified thoughts without guessing whether ordinary
 * prose is a thought. Keep the original order of actions and dialogue.
 * This applies only to assistant output, never to persona input.
 */
export function normalizeAssistantThoughts(value: string): string {
  let text = normalizeThoughtMarkers(stripPrivateNarrativeBlocks(value));
  // Some models wrap the entire marked block in Markdown emphasis.
  text = text.replace(/\*{1,2}[ \t]*(\[pensamento\][\s\S]*?\[\/pensamento\])[ \t]*\*{1,2}/g, "$1");
  // Legacy explicit label, limited to a single paragraph.
  text = text.replace(
    /(^|\n\s*\n)\s*\*{0,2}(?:Pensamento(?: interno)?|Thought)\s*:\s*([^\n]+)(?=\n|$)/gi,
    (_, boundary: string, content: string) =>
      `${boundary}[pensamento]${content.trim().replace(/^\*{1,2}|\*{1,2}$/g, "")}[/pensamento]`,
  );
  // Normalize a missing closer only when a clear next paragraph (speech or
  // action) establishes the boundary. Never swallow the following dialogue.
  text = text.replace(
    /\[pensamento\]((?:(?!\[\/?pensamento\])[\s\S])*?)(?=\n\s*\n\s*(?:"|“|«|—|\*\S))/g,
    (match, content: string, offset: number) => {
      const following = text.slice(offset + match.length);
      const nextMarker = following.match(/\[\/?pensamento\]/)?.[0];
      return nextMarker === "[/pensamento]"
        ? match
        : `[pensamento]${content.trimEnd()}[/pensamento]`;
    },
  );
  // Remove stray formatting inside a recognized thought only.
  return text.replace(
    /(\[pensamento\])([\s\S]*?)(\[\/?pensamento\])/g,
    (_, open: string, content: string, close: string) =>
      open +
      content
        .trim()
        .replace(/^\*{1,2}|\*{1,2}$/g, "")
        .trim() +
      close,
  );
}

export type PreparedAssistantReply =
  | { status: "ready"; text: string }
  | { status: "limited"; text: string; trimmed: boolean }
  | { status: "rejected" };

/** Formatting is not a signal of provider failure. Repair only explicit markers
 * and do not treat ordinary prose as a thought or delete a valid response. */
function closeExplicitThoughts(value: string): string {
  let inside = false;
  const text = value.replace(/\[\/?pensamento\]/g, (marker) => {
    if (inside) {
      inside = false;
      return "[/pensamento]";
    }
    if (marker === "[pensamento]") {
      inside = true;
      return marker;
    }
    return "";
  });
  return inside ? text.trimEnd() + "[/pensamento]" : text;
}

/** Check a candidate ending only when the provider reports a token limit.
 * Missing punctuation, quotes and Markdown must NEVER reject a normal stop. */
function completeBoundary(value: string): boolean {
  const segments = parseNarrativeSegments(value);
  const last =
    segments
      .at(-1)
      ?.text.trim()
      .split(/\n\s*\n/)
      .at(-1)
      ?.trim() ?? "";
  if (!/[.!?…](?:["”»'’)*_\]]*)$/.test(last)) return false;
  if (last.startsWith('"') && (last.match(/"/g)?.length ?? 0) % 2 !== 0) return false;
  if (last.startsWith("“") && !last.includes("”")) return false;
  if (last.startsWith("«") && !last.includes("»")) return false;
  // A candidate ending inside an unfinished emphasis span is not a boundary.
  const stars = [...last.matchAll(/(?<!\\)\*+/g)].map((match) => match[0].length);
  return ![1, 2, 3].some((length) => stars.filter((size) => size === length).length % 2 !== 0);
}

/** A closing quotation mark or emphasis delimiter is formatting, not a
 * newly invented sentence. Only close an explicitly opened final paragraph. */
function closeBoundaryFormatting(value: string): string {
  if (!/[.!?…]$/.test(value) || value.endsWith("[/pensamento]")) return value;
  const paragraph =
    value
      .split(/\n\s*\n/)
      .at(-1)
      ?.trim() ?? "";
  if (paragraph.startsWith('"') && (paragraph.match(/"/g)?.length ?? 0) === 1) return value + '"';
  if (paragraph.startsWith("“") && !paragraph.includes("”")) return value + "”";
  if (paragraph.startsWith("«") && !paragraph.includes("»")) return value + "»";
  if (paragraph.startsWith("*") && !paragraph.slice(1).includes("*")) return value + "*";
  return value;
}

export function prepareAssistantReply(raw: string, finishReason: string): PreparedAssistantReply {
  // Do not save moderation-blocked output, tool calls, transport failures or
  // an empty answer. Unknown/other is a normal terminator on some adapters.
  if (!["stop", "other", "length"].includes(finishReason)) return { status: "rejected" };
  const text = closeExplicitThoughts(normalizeAssistantThoughts(raw)).trim();
  if (!parseNarrativeSegments(text).some((part) => /[\p{L}\p{N}]/u.test(part.text))) {
    return { status: "rejected" };
  }
  if (finishReason !== "length") return { status: "ready", text };
  const closedText = closeBoundaryFormatting(text);
  if (completeBoundary(closedText)) return { status: "limited", text: closedText, trimmed: false };

  // Limit reached mid-sentence: keep the longest complete prefix already
  // generated, never fabricate a continuation. An explicit thought closer
  // may be appended as formatting, not narrative. Never split a marker.
  const ends = [...text.matchAll(/[.!?…]+["”»'’)*_]*(?:\[\/pensamento\])?(?=\s|$)/g)];
  for (const match of ends.reverse()) {
    const prefix = closeBoundaryFormatting(
      closeExplicitThoughts(text.slice(0, match.index! + match[0].length)).trim(),
    );
    if (completeBoundary(prefix)) return { status: "limited", text: prefix, trimmed: true };
  }
  return { status: "rejected" };
}
