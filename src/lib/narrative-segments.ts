// Do not display an accidental echo of private prompt blocks, including an unfinished block during streaming.
export function stripPrivateNarrativeBlocks(value: string): string {
  return value
    .replace(/<(HIDDEN_TRUTH|STORY_RULES)(?:\s+[^<>]*?)?\s*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
    .replace(/<\/?(?:HIDDEN_TRUTH|STORY_RULES)\s*>/gi, "");
}

// Model-facing structure tags must never be shown as narrative text.
export function stripNarrativeControlTags(value: string): string {
  return stripPrivateNarrativeBlocks(value)
    .replace(
      /<\/?(?:USER_NARRATIVE|CURATED_STORY_MEMORY|USER_TEXT|DIALOGUE|MENTAL_SPEECH|MEMORY_OR_DREAM|CHARACTER_CANON|CURRENT_STORY|STORY_BACKGROUND|STYLE_EXAMPLES|USER_PERSONA|STORY_MEMORY)(?:\s+[^<>]*?)?\s*\/?>/gi,
      "",
    )
    .replace(/<\/?(?:thought|thinking)\s*>/gi, (tag) =>
      tag.toLowerCase().startsWith("</") ? "</thought>" : "<thought>",
    );
}

/**
 * Providers can mix square brackets, braces and angle brackets in the
 * same delimiter (e.g. {/pensamento]). Normalize only explicit marker
 * names, never infer thoughts from prose or alter their position.
 */
export function normalizeThoughtMarkers(value: string): string {
  return value.replace(
    /(?:\[|\{|<)\s*(\/?)\s*(?:pensamento|thought|thinking|mental_speech)\s*(?:\]|\}|>)/gi,
    (_marker, closing: string) => (closing ? "[/pensamento]" : "[pensamento]"),
  );
}

export type NarrativeSegment = { type: "body" | "thought"; text: string };

export function parseNarrativeSegments(text: string): NarrativeSegment[] {
  // The model sometimes closes a thought by repeating [pensamento] instead
  // of [/pensamento]. Parse marker pairs in their original order so both
  // forms render as a thought WITHOUT moving any part of the story.
  //
  // Unpaired openings are treated as ordinary body text, never as a thought
  // that would swallow all subsequent dialogue.
  const normalized = stripNarrativeControlTags(normalizeThoughtMarkers(text));
  const markers = /\[\/?pensamento\]/g;
  const segments: NarrativeSegment[] = [];
  let body = "";
  let thought = "";
  let insideThought = false;
  let cursor = 0;

  const emit = (type: NarrativeSegment["type"], value: string) => {
    const content = value.trim();
    if (!content) return;
    if (type === "body" && segments.at(-1)?.type === "body") {
      segments[segments.length - 1]!.text += "\n" + content;
    } else {
      segments.push({ type, text: content });
    }
  };

  for (const match of normalized.matchAll(markers)) {
    const position = match.index ?? cursor;
    if (insideThought) thought += normalized.slice(cursor, position);
    else body += normalized.slice(cursor, position);

    const marker = match[0];
    const closing = marker === "[/pensamento]";
    if (insideThought) {
      // Explicit closing marker OR a repeated opening marker: both close
      // the currently open thought; the second case fixes Gemini/Groq output.
      emit("thought", thought);
      thought = "";
      insideThought = false;
    } else if (!closing) {
      emit("body", body);
      body = "";
      insideThought = true;
    }
    // Ignore unmatched closing tokens; do not expose transport tags.
    cursor = position + marker.length;
  }

  if (insideThought) {
    // One orphan opening tag is not a thought. Preserve readable text
    // without exposing the tag or reinterpreting following dialogue.
    body += thought + normalized.slice(cursor);
  } else {
    body += normalized.slice(cursor);
  }
  emit("body", body);

  return segments.length
    ? segments
    : [{ type: "body", text: normalized.replace(markers, "").trim() }];
}

/** The same visibility rule applies to previews, history and captured scenes. */
export function visibleNarrativeText(text: string, showThoughts = false): string {
  return parseNarrativeSegments(text)
    .filter((segment) => showThoughts || segment.type === "body")
    .map((segment) => segment.text)
    .join("\n");
}
