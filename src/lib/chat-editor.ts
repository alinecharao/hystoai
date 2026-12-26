export function insertThought(text: string, start: number, end: number) {
  const open = "[pensamento]";
  const close = "[/pensamento]";
  const selected = text.slice(start, end);
  const prefix = text.slice(0, start).toLowerCase();
  if (prefix.lastIndexOf(open) > prefix.lastIndexOf(close)) return { text, start, end };
  // Never nest control markers inside an already selected thought.
  if (selected.includes(open) || selected.includes(close)) return { text, start, end };
  const next = text.slice(0, start) + open + selected + close + text.slice(end);
  return { text: next, start: start + open.length, end: start + open.length + selected.length };
}
const foldHistory = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");

export function historyMatches(text: string, query: string): boolean {
  const needle = foldHistory(query.trim());
  return needle !== "" && foldHistory(text).includes(needle);
}

/** Offset pairs refer to the original UTF-16 text, including combining marks. */
export function historyMatchRanges(text: string, query: string): { start: number; end: number }[] {
  const needle = foldHistory(query.trim());
  if (!needle) return [];
  let folded = "";
  const offsets: { start: number; end: number }[] = [];
  for (const part of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const normalized = foldHistory(part[0]);
    folded += normalized;
    for (let i = 0; i < normalized.length; i++) {
      offsets.push({ start: part.index, end: part.index + part[0].length });
    }
  }
  const matches = [];
  for (let from = 0; ;) {
    const index = folded.indexOf(needle, from);
    if (index < 0) break;
    matches.push({ start: offsets[index]!.start, end: offsets[index + needle.length - 1]!.end });
    from = index + needle.length;
  }
  return matches;
}
