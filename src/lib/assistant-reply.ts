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

/** Refuse a cut-off turn rather than authoring the missing words ourselves. */
export function assistantReplyIssue(
  raw: string,
  finishReason: string,
): "incomplete" | "format" | null {
  if (finishReason !== "stop") return "incomplete";
  const text = normalizeAssistantThoughts(raw).trim();
  if (!text) return "incomplete";
  // Explicit tags must be paired. Repeated opening tags are tolerated as
  // closing tags, as in the existing display parser.
  const markers = text.match(/\[\/?pensamento\]/g) ?? [];
  let inside = false;
  for (const marker of markers) {
    if (inside) inside = false;
    else if (marker === "[pensamento]") inside = true;
    else return "format";
  }
  if (inside) return "format";
  const segments = parseNarrativeSegments(text);
  for (const { type, text: segment } of segments) {
    if (type !== "body") continue;
    // A paragraph with a lone asterisk (as in the reported capture) is
    // ambiguous: don't turn ordinary narration into a thought by guessing.
    for (const paragraph of segment.split(/\n\s*\n/)) {
      const trimmed = paragraph.trim();
      const emphasis = [...trimmed.matchAll(/(?<!\\)\*+/g)].map((marker) => marker[0].length);
      if (
        (trimmed.startsWith("*") || trimmed.endsWith("*")) &&
        [1, 2, 3].some((length) => emphasis.filter((size) => size === length).length % 2 !== 0)
      )
        return "format";
    }
  }
  const last =
    segments
      .at(-1)
      ?.text.trim()
      .split(/\n\s*\n/)
      .at(-1)
      ?.trim() ?? "";
  // A stop can still arrive after an incomplete sentence. Require a natural
  // terminal punctuation (possibly followed by closing Markdown/quotes).
  if (!/[.!?…](?:["”»'’)*_\]]*)$/.test(last)) return "incomplete";
  if (last.startsWith('"') && (last.match(/"/g)?.length ?? 0) % 2 !== 0) return "incomplete";
  if (last.startsWith("“") && !last.includes("”")) return "incomplete";
  return null;
}
