import { describe, expect, it } from "vitest";
import { prepareAssistantReply, normalizeAssistantThoughts } from "@/lib/assistant-reply";
import { sceneThoughtSegments, withoutPrivateThoughts } from "@/lib/scene-presence";

describe("Assistant reply integrity", () => {
  it("recognizes explicitly marked thoughts surrounded by stray emphasis", () => {
    const text =
      '*Ele ponderou.*\n\n*[pensamento]*Dispersar o grupo reduz o risco.*[/pensamento]*\n\n"Boa ideia."';
    expect(sceneThoughtSegments("Lucius", text)).toEqual([
      { type: "body", text: "*Ele ponderou.*" },
      { type: "thought", text: "Dispersar o grupo reduz o risco." },
      { type: "body", text: '"Boa ideia."' },
    ]);
    expect(prepareAssistantReply(text, "stop").status).toBe("ready");
    expect(withoutPrivateThoughts(text)).not.toContain("Dispersar");
  });

  it("does not remove italics from adjacent narration paragraphs around a thought", () => {
    const text = "*Ele ponderou.*\n\n[pensamento]Preciso agir.[/pensamento]\n\n*Ele respirou.*";
    expect(normalizeAssistantThoughts(text)).toBe(text);
    expect(prepareAssistantReply(text, "stop").status).toBe("ready");
    expect(prepareAssistantReply('*Ele ponderou.* "Boa ideia."', "stop").status).toBe("ready");
    expect(
      prepareAssistantReply('*Ele ponderou.*\n\n"Não terminei esta fala.', "stop").status,
    ).toBe("ready");
  });

  it("repairs clear thoughts with a missing closing marker without swallowing the next dialogue", () => {
    const text = '*Ele ponderou.*\n\n[pensamento]Preciso agir.*\n\n"Boa ideia."';
    expect(normalizeAssistantThoughts(text)).toContain("[pensamento]Preciso agir.[/pensamento]");
    expect(prepareAssistantReply(text, "stop").status).toBe("ready");
  });

  it("recognizes explicit legacy labels and XML tags without treating plain narration as a thought", () => {
    const text =
      '*Ele inclinou a cabeça.*\n\nPensamento: Não esperava isso.\n\n<MENTAL_SPEECH>Outra ideia.</MENTAL_SPEECH>\n\n"Entendo."';
    expect(
      sceneThoughtSegments("Lucius", text)
        .filter((s) => s.type === "thought")
        .map((s) => s.text),
    ).toEqual(["Não esperava isso.", "Outra ideia."]);
    expect(prepareAssistantReply(text, "stop").status).toBe("ready");
    expect(normalizeAssistantThoughts("*Ele sorriu.*")).toBe("*Ele sorriu.*");
  });

  it("never rejects a normal finish for punctuation, malformed formatting or adapter other", () => {
    for (const reason of ["stop", "other"]) {
      for (const text of [
        '"Entendo"',
        "— Tudo bem",
        '*Ele ponderou.*\n\nDispersar o grupo reduz o risco.*\n\n"Boa ideia."',
        '"Não terminei esta fala.',
      ]) {
        expect(prepareAssistantReply(text, reason)).toEqual({ status: "ready", text });
      }
    }
  });

  it("keeps complete text on length and salvages actual truncated answers", () => {
    expect(prepareAssistantReply('"Uma frase completa."', "length")).toEqual({
      status: "limited",
      text: '"Uma frase completa."',
      trimmed: false,
    });
    expect(
      prepareAssistantReply(
        '"Não é uma má ideia. Espalhar o rebanho dificulta o trabalho de qualquer agente que',
        "length",
      ),
    ).toEqual({ status: "limited", text: '"Não é uma má ideia."', trimmed: true });
    expect(
      prepareAssistantReply(
        "*Ele ponderou.*\n\n[pensamento]Preciso agir. Quero saber o que",
        "length",
      ),
    ).toEqual({
      status: "limited",
      text: "*Ele ponderou.*\n\n[pensamento]Preciso agir.[/pensamento]",
      trimmed: true,
    });
    expect(prepareAssistantReply("Uma frase ainda sem", "length")).toEqual({ status: "rejected" });
  });

  it("closes explicitly marked thoughts without treating normal content as thought", () => {
    expect(prepareAssistantReply("Ele respirou.\n\n[pensamento]Estou preocupado", "stop")).toEqual({
      status: "ready",
      text: "Ele respirou.\n\n[pensamento]Estou preocupado[/pensamento]",
    });
    expect(prepareAssistantReply("  ", "stop")).toEqual({ status: "rejected" });
    for (const reason of ["content-filter", "error", "tool-calls"]) {
      expect(prepareAssistantReply('"Uma frase completa."', reason)).toEqual({
        status: "rejected",
      });
    }
  });
});
