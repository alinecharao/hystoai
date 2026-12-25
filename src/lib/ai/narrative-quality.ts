import { normalizeThoughtMarkers } from "@/lib/narrative-segments";
import { withoutUserThoughts } from "@/lib/narrative-input";

/** Shared, concise instructions for ALL chosen providers, including Groq. */
export const NARRATIVE_QUALITY_POLICY = [
  "IDIOMA E ESCRITA — PORTUGUÊS BRASILEIRO: escreva diretamente em português brasileiro natural, não como tradução literal de outro idioma. Revise silenciosamente ortografia, acentuação, concordância de gênero e número, regência, pronomes, conjugação e tempos verbais; elimine palavras estrangeiras acidentais, calques e frases sem sentido. Revise cada frase inteira: sujeito, verbo e complementos devem ser coerentes; nunca insira nomes de cidades ou pessoas entre um verbo e seu objeto sem função gramatical. Preserve a voz e o registro de cada personagem, inclusive coloquialismo intencional, nomes próprios, títulos e termos do universo ficcional. Use outro idioma somente se o usuário pedir explicitamente ou se uma fala/citação estrangeira for intencional na cena; não mude o idioma de toda a narrativa por uma palavra estrangeira no turno.",
  "HISTÓRIA CONTÍNUA, SEM FINAL AUTOMÁTICO: cada resposta é apenas um turno de uma história interativa, não um conto a ser concluído. Encerrar a resposta não é encerrar a história. Não escreva FIM, THE END, epílogo, desfecho total, despedida definitiva, salto para o futuro, resolução de todos os conflitos ou resumo de destinos por iniciativa própria. Não acelere romance, mistério ou arco narrativo para fechar a trama. Só finalize a história se o usuário, como autor, pedir explicitamente seu encerramento agora; uma fala de personagem, pensamento privado, término de uma cena ou objetivo cumprido não é autorização. Consequências e acontecimentos previstos no cânone e nas regras continuam válidos, mas não implicam encerrar toda a história. Deixe a próxima ação da persona em aberto, sem forçar uma pergunta a cada turno.",
  "CONTINUIDADE SEM REPETIÇÃO: considere primeiro o último acontecimento e o histórico disponível. Nomes de lugares, pessoas e objetos são entidades distintas: use-os somente quando pertinentes à cena e na função correta; referências antigas não são vocabulário obrigatório nem acontecimentos atuais. Não faça o usuário repetir nome, relação, local, instrução, ação, informação ou correção já registrada; mantenha o fato corrigido nas respostas seguintes, sem inventar retcons, reiniciar cenas ou perguntar novamente o que já foi respondido. Uma correção editorial explícita do usuário prevalece sobre uma invenção anterior da IA, mas não se torna automaticamente conhecimento dos personagens. Se uma informação indispensável estiver realmente ausente, não invente; peça apenas o esclarecimento necessário. O histórico pode estar incompleto: não suponha que um fato omitido nunca aconteceu ou que a trama chegou ao fim.",
].join("\n");

/** A deliberately narrow author command (never quoted dialogue or private thought). */
export function explicitlyRequestsStoryEnding(input: string): boolean {
  const visible = withoutUserThoughts(input).trim().replace(/\s+/g, " ");
  return /^(?:(?:fora da (?:cena|história)|nota d[ao] autor[ae]?|ooc)\s*:\s*)?(?:(?:por favor|agora),?\s+)?(?:(?:pode|quero|quero que você)\s+)?(?:encerre|encerrar|finalize|finalizar|conclua|concluir|termine|terminar)\s+(?:a|esta|essa|nossa)\s+história(?:\s+agora)?(?:,?\s+por favor)?[.!?]?$/iu.test(
    visible,
  );
}

/** Remove only an unmistakable standalone editorial end card, never prose,
 * dialogue, words inside thoughts, or a passage of the closing scene. */
export function stripUnrequestedStoryEnd(reply: string, userInput: string): string {
  if (explicitlyRequestsStoryEnding(userInput)) return reply;
  const marker =
    /(?:^|\r?\n)[ \t]*(?:#{1,6}[ \t]+)?(?:\*{1,3}|_{1,3})?[ \t]*(?:fim(?: da hist[oó]ria)?|the end)[.!]?[ \t]*(?:\*{1,3}|_{1,3})?[ \t]*$/iu;
  let result = reply.trimEnd();
  for (;;) {
    const match = marker.exec(result);
    if (!match) return result;
    const prefix = result.slice(0, match.index);
    // A terminal label inside an unclosed thought is not an editorial card.
    let inside = false;
    for (const tag of normalizeThoughtMarkers(prefix).matchAll(/\[\/?pensamento\]/gi)) {
      if (inside) inside = false;
      else if (tag[0].toLowerCase() === "[pensamento]") inside = true;
    }
    if (inside) return result;
    result = prefix.trimEnd();
  }
}

/** Repair only the unmistakable pattern pronoun + clothing verb + adverb +
 * stray proper name + direct clothing object. Never blacklist an actual name
 * or rewrite quoted speech, marked thoughts or dialogue lines. */
export function repairNarrativeNameIntrusions(reply: string): string {
  const intrusion =
    /(\b(?:[Ee]le|[Ee]la)[ \t]+(?:desabotoou|abotoou|retirou|removeu|ajustou|afrouxou|apertou|abriu|fechou)[ \t]+\p{Ll}+mente[ \t]+)\p{Lu}[\p{Ll}\p{M}-]{2,}[ \t]+((?:o|a|os|as)[ \t]+(?:(?:primeir[oa]s?|últim[oa]s?)[ \t]+)?(?:botão|botões|sobretudo|camisa|casaco|cinto|gola|mangas?|vestido|capa|sapatos?|luvas?|fivelas?|cordões|zíper)\b)/gu;
  const protectedSpans =
    /\[pensamento\][\s\S]*?(?:\[\/pensamento\]|$)|"[^"]*(?:"|$)|“[^”]*(?:”|$)|«[^»]*(?:»|$)|‘[^’]*(?:’|$)|^\s*[—–][^\n]*/gm;
  let result = "";
  let cursor = 0;
  for (const span of reply.matchAll(protectedSpans)) {
    result += reply.slice(cursor, span.index).replace(intrusion, "$1$2") + span[0];
    cursor = span.index + span[0].length;
  }
  return result + reply.slice(cursor).replace(intrusion, "$1$2");
}
