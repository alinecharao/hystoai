import { normalizeAssistantThoughts } from "@/lib/assistant-reply";
import { parseNarrativeSegments } from "@/lib/narrative-segments";

type Turn = { role: string; content: string };
export type Presence = "absent" | "present" | "unknown";
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
/** Only explicit, named, affirmative narrative actions change this gate.
 * Dialogue, thoughts, negations and hypothetical sentences are not evidence.
 * Unknown context is left to the narrative policy rather than guessed. */
export function updateScenePresence(
  name: string,
  text: string,
  previous: Presence = "unknown",
): Presence {
  const full = fold(name).trim();
  if (!full) return previous;
  const first = full.split(/\s+/)[0]!;
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const names = [full, first]
    .filter((v, i, a) => v.length >= 2 && a.indexOf(v) === i)
    .map(escape)
    .join("|");
  if (!names) return previous;
  const body = fold(
    parseNarrativeSegments(text)
      .filter((s) => s.type === "body")
      .map((s) => s.text)
      .join("\n"),
  ).replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, " ");
  const sentences = body.split(/[.!?;\n]+/);
  let result = previous;
  const actor = new RegExp(`(?:^|[\\s*])(?:${names})\\s+(?:ja\\s+|entao\\s+)?(.*)`, "i");
  for (const sentence of sentences) {
    if (
      /^\s*[*_]*(?:se|caso)\b/.test(sentence) ||
      /\b(?:talvez|imaginei|sonhei|queria|poderia|iria|parecia|nao sabia|lembrei que|ontem|anos atras)\b/.test(
        sentence,
      )
    )
      continue;
    const action = actor.exec(sentence.trim())?.[1];
    if (
      !action ||
      /^(?:nao\s+(?!estava mais|esta mais|estava (?:aqui|ali|presente|na sala|no local|na cena)|esta (?:aqui|ali|presente|na sala|no local|na cena)))/.test(
        action,
      )
    )
      continue;
    if (
      /\b(?:comigo|juntos?|o acompanhei|a acompanhei|e eu segui|e voltou|e retornou)\b/.test(action)
    ) {
      result = "unknown";
      continue;
    }
    if (
      /^(?:saiu(?:\s*$|\s+(?:da sala|do quarto|do local|do castelo|da cena|de elevador|pela porta|para outro|para outra|e fechou))\b|se retirou\b|foi embora\b|foi para (?:outro|outra)\b|deixou (?:a sala|o local|o quarto|o castelo|a cena)\b|entrou no elevador\b|estava (?:ausente|em outro|em outra|longe)\b|nao (?:estava|esta) (?:mais |aqui|ali|presente|na sala|no local|na cena)\b)/.test(
        action,
      )
    )
      result = "absent";
    if (
      /^(?:voltou\b|retornou\b|reapareceu\b|chegou\b|entrou (?:na sala|no quarto|no local|no salao)\b|estava (?:presente|aqui|ali|ao meu lado)\b|me abracou\b|segurou minha mao\b|se aproximou de mim\b)/.test(
        action,
      )
    )
      result = "present";
  }
  return result;
}
export function presenceAfterTurn(name: string, turn: Turn, previous: Presence): Presence {
  if (turn.role === "user") return updateScenePresence(name, turn.content, previous);
  if (turn.role === "assistant" && previous !== "absent")
    return updateScenePresence(name, turn.content, previous);
  return previous;
}
export function hasExplicitAbsence(name: string, history: readonly Turn[]): boolean {
  return (
    history.reduce<Presence>((state, turn) => presenceAfterTurn(name, turn, state), "unknown") ===
    "absent"
  );
}

/** Within a single reply, a character's explicit departure also blocks later thoughts. */
export function sceneThoughtSegments(name: string, text: string) {
  let presence: Presence = "unknown";
  return parseNarrativeSegments(normalizeAssistantThoughts(text)).filter((segment) => {
    if (segment.type === "body") {
      if (presence !== "absent") presence = updateScenePresence(name, segment.text, presence);
      return true;
    }
    return presence !== "absent";
  });
}
export function withoutThoughtsAfterDeparture(name: string, text: string): string {
  const normalized = normalizeAssistantThoughts(text);
  const original = parseNarrativeSegments(normalized);
  const filtered = sceneThoughtSegments(name, text);
  return original.length === filtered.length
    ? normalized
    : filtered
        .map((segment) =>
          segment.type === "thought" ? `[pensamento]${segment.text}[/pensamento]` : segment.text,
        )
        .join("\n\n");
}
export const ABSENCE_POLICY =
  "AUSÊNCIA EXPLÍCITA CONFIRMADA: o personagem principal saiu ou está em outro local na última ação estabelecida pelo usuário. Não escreva blocos de pensamento dele, não invente retorno, corte de cena, observação remota ou presença. Prossiga somente com os participantes presentes.";
export function withoutPrivateThoughts(text: string): string {
  const normalized = normalizeAssistantThoughts(text);
  const segments = parseNarrativeSegments(normalized);
  return segments.some((s) => s.type === "thought")
    ? segments
        .filter((s) => s.type === "body")
        .map((s) => s.text)
        .join("\n\n")
    : normalized;
}
