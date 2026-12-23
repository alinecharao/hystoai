/**
 * Project a user turn onto model-visible narrative without changing the saved
 * message. Only explicit mental-speech markers are interpreted; asterisks,
 * quotation marks and ordinary brackets retain their original meaning.
 *
 * Fail closed on an unfinished private block (including nested openings).
 * An orphan closer also makes the preceding unbounded fragment unsafe.
 * Never use the tolerant display parser for privacy decisions.
 */
export function withoutUserThoughts(content: string): string {
  const markers =
    /(?:\[|\{|<)\s*(\/?)\s*(?:pensamento|thought|thinking|mental_speech|memory_or_dream)\s*(?:\]|\}|>)/gi;
  let visible = "";
  let cursor = 0;
  let depth = 0;
  for (const marker of content.matchAll(markers)) {
    const position = marker.index!;
    if (marker[1]) {
      if (depth > 0) depth--;
      // A closer without an opener: omit the ambiguous preceding fragment.
    } else {
      if (depth === 0) visible += content.slice(cursor, position);
      depth++;
    }
    cursor = position + marker[0].length;
  }
  if (depth === 0) visible += content.slice(cursor);
  return visible;
}

export const NO_OBSERVABLE_USER_INPUT =
  "Nenhuma fala, ação ou acontecimento observável novo foi fornecido. Continue naturalmente a cena em curso sem inventar ações, sentimentos, pensamentos ou decisões da persona.";

export function serializeUserMessageForModel(content: string): string {
  if (!content.trim()) return content;
  const visible = withoutUserThoughts(content);
  if (!visible.trim())
    return `<USER_NARRATIVE role="user" source="observable">\n</USER_NARRATIVE>\nDIREÇÃO DE CENA: ${NO_OBSERVABLE_USER_INPUT}`;
  return `<USER_NARRATIVE role="user" source="observable">\n${visible}\n</USER_NARRATIVE>`;
}
