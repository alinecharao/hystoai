import { describe, expect, it } from "vitest";
import {
  NARRATIVE_QUALITY_POLICY,
  explicitlyRequestsStoryEnding,
  stripUnrequestedStoryEnd,
} from "@/lib/ai/narrative-quality";
import { buildRelevantPastUserContext } from "@/lib/ai/narrative-recall";

describe("Narrative quality and ongoing stories", () => {
  it("enforces natural Brazilian Portuguese and distinguishes a turn from an ending", () => {
    expect(NARRATIVE_QUALITY_POLICY).toContain("concordância");
    expect(NARRATIVE_QUALITY_POLICY).toContain("não como tradução literal");
    expect(NARRATIVE_QUALITY_POLICY).toContain("Encerrar a resposta não é encerrar a história");
    expect(NARRATIVE_QUALITY_POLICY).toContain("correção editorial");
    expect(NARRATIVE_QUALITY_POLICY).toContain("nomes próprios");
  });

  it.each(["FIM", "**FIM DA HISTÓRIA.**", "## THE END", "_Fim_"])(
    "removes an unrequested standalone ending card %s",
    (marker) => {
      const scene = '*Ele segurou a porta.*\n\n"Vamos continuar?"';
      expect(stripUnrequestedStoryEnd(scene + "\n\n" + marker, "Continuo olhando para ele.")).toBe(
        scene,
      );
    },
  );

  it("preserves dialogue, literary prose, marked thoughts and author-approved ending", () => {
    for (const text of [
      '"Este é o fim."',
      "O fim da história era conhecido por poucos.",
      "[pensamento]Não quero o fim.[/pensamento]",
      "{pensamento]Não quero isto.\nFIM",
      '"FIM"',
    ]) {
      expect(stripUnrequestedStoryEnd(text, "Continuar")).toBe(text);
    }
    for (const input of [
      "Encerre a história",
      "Fora da cena: finalize esta história.",
      "Pode concluir a história, por favor?",
      "Quero encerrar a história agora",
    ]) {
      expect(explicitlyRequestsStoryEnding(input)).toBe(true);
      expect(stripUnrequestedStoryEnd("A última cena.\n\nFIM", input)).toContain("FIM");
    }
    for (const input of [
      '"Encerre a história"',
      "[pensamento]Encerre a história[/pensamento]",
      "Não encerre a história",
      "Encerre a cena",
      "[[cmd:continue]]",
    ]) {
      expect(explicitlyRequestsStoryEnding(input)).toBe(false);
    }
  });
});

describe("Bounded historical recall", () => {
  it("recalls relevant earlier user facts in order, excluding thoughts and assistant inventions", () => {
    const older = [
      {
        role: "user",
        content:
          "Aline entregou o medalhão prateado ao Lucius. [pensamento]SEGREDO DO MEDALHÃO PRATEADO[/pensamento]",
      },
      {
        role: "assistant",
        content: "Lucius encontrou um medalhão prateado com uma maldição inventada.",
      },
      { role: "user", content: "O medalhão prateado pertence à família de Serena." },
      { role: "user", content: "A visita à praia foi tranquila." },
      { role: "user", content: "[[cmd:continue]]" },
    ];
    const recall = buildRelevantPastUserContext(older, "Lucius, lembra do medalhão prateado?", []);
    expect(recall).toContain("Aline entregou");
    expect(recall).toContain("pertence à família");
    expect(recall.indexOf("Aline entregou")).toBeLessThan(recall.indexOf("pertence à família"));
    expect(recall).not.toContain("SEGREDO");
    expect(recall).not.toContain("maldição inventada");
    expect(recall).not.toContain("praia");
    expect(recall).not.toContain("[[cmd");
  });

  it("does not send unrelated or oversized turns; never splits prior source text", () => {
    const huge = "medalhão prateado " + "X".repeat(500);
    expect(
      buildRelevantPastUserContext([{ role: "user", content: huge }], "medalhão prateado", []),
    ).toBe("");
    expect(
      buildRelevantPastUserContext(
        [{ role: "user", content: "medalhão prateado" }],
        "flores amarelas",
        [],
      ),
    ).toBe("");
    const rows = Array.from({ length: 10 }, (_, i) => ({
      role: "user",
      content: "medalhão prateado " + i + " " + "X".repeat(300),
    }));
    expect(buildRelevantPastUserContext(rows, "medalhão prateado", []).length).toBeLessThanOrEqual(
      1200,
    );
  });
});
