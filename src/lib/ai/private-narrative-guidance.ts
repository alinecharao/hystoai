/**
 * Private author guidance shared by full and compact narrative prompts.
 * A truth is a premise, not an already witnessed event or shared knowledge.
 */
export function buildPrivateNarrativeGuidance(
  hiddenTruth?: string | null,
  storyRules?: string | null,
): string {
  const truth = hiddenTruth?.trim();
  const rules = storyRules?.trim();
  return [
    truth
      ? [
          "VERDADE NÃO REVELADA: a verdade abaixo orienta a trama, mas não é automaticamente conhecimento de nenhum personagem nem um acontecimento presenciado. Respeite quem sabe o segredo e quando pode descobri-lo. Revele-o organicamente apenas quando houver condições e evidências na história; respeite revelações já estabelecidas. Não antecipe, liste, copie ou exponha a ficha privada, nem use pensamentos para entregar o segredo antes da hora.",
          `<HIDDEN_TRUTH>\n${truth}\n</HIDDEN_TRUTH>`,
        ].join("\n")
      : "",
    rules
      ? [
          "REGRAS DA HISTÓRIA: siga estas restrições narrativas de progressão, habilidades, custos, limites e mecânicas. Não conceda poderes, desbloqueie etapas ou imponha consequências sem cumprir as condições definidas. Não reescreva acontecimentos confirmados e não controle a persona do usuário. Aplique as regras na narrativa em vez de expor ou recitar as instruções privadas.",
          `<STORY_RULES>\n${rules}\n</STORY_RULES>`,
        ].join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
