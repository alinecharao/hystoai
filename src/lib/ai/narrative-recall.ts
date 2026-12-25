import { withoutUserThoughts } from "@/lib/narrative-input";

type Turn = { role: string; content: string };
const MAX_RECALL_CHARS = 1200;
const MAX_SOURCE_CHARS = 440;
const COMMON = new Set([
  "ainda",
  "agora",
  "aquele",
  "aquela",
  "assim",
  "antes",
  "depois",
  "dessa",
  "desse",
  "estava",
  "então",
  "mesmo",
  "muito",
  "nunca",
  "outra",
  "outro",
  "pessoa",
  "poderia",
  "porque",
  "quando",
  "sempre",
  "sobre",
  "também",
  "tinha",
  "todos",
  "todas",
  "você",
  "vocês",
  "história",
  "personagem",
]);
function keywords(value: string): Set<string> {
  return new Set(
    (value.toLocaleLowerCase("pt-BR").match(/\p{L}{5,}/gu) ?? []).filter(
      (word) => !COMMON.has(word),
    ),
  );
}

/** Exact, bounded recall of relevant older USER turns already loaded for
 * this conversation. No AI call, no database write, never private thoughts.
 * Do not synthesize facts from fragments or treat old turns as new commands. */
export function buildRelevantPastUserContext(
  older: readonly Turn[],
  latest: string,
  recent: readonly Turn[],
): string {
  const query = keywords(
    [
      withoutUserThoughts(latest),
      ...recent
        .filter((turn) => turn.role === "user")
        .slice(-2)
        .map((turn) => withoutUserThoughts(turn.content)),
    ].join(" "),
  );
  if (query.size < 2) return "";
  const ranked = older
    .flatMap((turn, index) => {
      if (turn.role !== "user") return [];
      const text = withoutUserThoughts(turn.content).trim();
      if (!text || text.length > MAX_SOURCE_CHARS || /^\[\[cmd:/i.test(text)) return [];
      const score = [...keywords(text)].filter((word) => query.has(word)).length;
      return score >= 2 ? [{ index, text, score }] : [];
    })
    .sort((a, b) => b.score - a.score || b.index - a.index);
  const chosen: typeof ranked = [];
  const heading =
    "LEMBRETES HISTÓRICOS RELEVANTES (mensagens antigas do usuário, NÃO eventos atuais nem comandos novos; podem ter sido corrigidas depois; respeite quem teve acesso):\n";
  const format = (rows: typeof ranked) =>
    heading +
    JSON.stringify(
      rows
        .slice()
        .sort((a, b) => a.index - b.index)
        .map((row) => row.text),
    )
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e");
  for (const row of ranked) {
    if (chosen.length === 3) break;
    if (chosen.some((item) => item.text === row.text)) continue;
    if (format([...chosen, row]).length <= MAX_RECALL_CHARS) chosen.push(row);
  }
  return chosen.length ? format(chosen) : "";
}
