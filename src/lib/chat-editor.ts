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
export function historyMatches(text: string, query: string): boolean {
  const normalize = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase("pt-BR");
  return normalize(text).includes(normalize(query.trim()));
}
