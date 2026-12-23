import { describe, expect, it } from "vitest";
import { assistantReplyIssue, normalizeAssistantThoughts } from "@/lib/assistant-reply";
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
    expect(assistantReplyIssue(text, "stop")).toBeNull();
    expect(withoutPrivateThoughts(text)).not.toContain("Dispersar");
  });

  it("does not remove italics from adjacent narration paragraphs around a thought", () => {
    const text = "*Ele ponderou.*\n\n[pensamento]Preciso agir.[/pensamento]\n\n*Ele respirou.*";
    expect(normalizeAssistantThoughts(text)).toBe(text);
    expect(assistantReplyIssue(text, "stop")).toBeNull();
    expect(assistantReplyIssue('*Ele ponderou.* "Boa ideia."', "stop")).toBeNull();
    expect(assistantReplyIssue('*Ele ponderou.*\n\n"Não terminei esta fala.', "stop")).toBe(
      "incomplete",
    );
  });

  it("repairs clear thoughts with a missing closing marker without swallowing the next dialogue", () => {
    const text = '*Ele ponderou.*\n\n[pensamento]Preciso agir.*\n\n"Boa ideia."';
    expect(normalizeAssistantThoughts(text)).toContain("[pensamento]Preciso agir.[/pensamento]");
    expect(assistantReplyIssue(text, "stop")).toBeNull();
  });

  it("recognizes explicit legacy labels and XML tags without treating plain narration as a thought", () => {
    const text =
      '*Ele inclinou a cabeça.*\n\nPensamento: Não esperava isso.\n\n<MENTAL_SPEECH>Outra ideia.</MENTAL_SPEECH>\n\n"Entendo."';
    expect(
      sceneThoughtSegments("Lucius", text)
        .filter((s) => s.type === "thought")
        .map((s) => s.text),
    ).toEqual(["Não esperava isso.", "Outra ideia."]);
    expect(assistantReplyIssue(text, "stop")).toBeNull();
    expect(normalizeAssistantThoughts("*Ele sorriu.*")).toBe("*Ele sorriu.*");
  });

  it("rejects the screenshot's unfinished sentence even if the provider claims stop", () => {
    expect(
      assistantReplyIssue(
        '"Não é uma má ideia. Espalhar o rebanho dificulta o trabalho de qualquer agente que',
        "stop",
      ),
    ).toBe("incomplete");
    expect(assistantReplyIssue('"Uma frase completa."', "length")).toBe("incomplete");
    expect(assistantReplyIssue('"Uma frase completa."', "content-filter")).toBe("incomplete");
    expect(assistantReplyIssue('"Uma frase completa."', "stop")).toBeNull();
    expect(
      assistantReplyIssue(
        '*Ele observou.*\n\nDispersar o grupo reduz o risco.*\n\n"Boa ideia."',
        "stop",
      ),
    ).toBe("format");
  });
});
