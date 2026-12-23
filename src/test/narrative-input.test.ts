import { describe, expect, it } from "vitest";
import {
  serializeUserMessageForModel,
  withoutUserThoughts,
  NO_OBSERVABLE_USER_INPUT,
} from "@/lib/narrative-input";

describe("Story input formatting", () => {
  it("preserves typographic and straight dialogue without claiming who spoke", () => {
    const source = '“Vamos pra sala da mamãe?”\n"Vão reto que vocês chegam."';
    expect(serializeUserMessageForModel(source)).toContain(source);
    expect(serializeUserMessageForModel(source)).not.toContain('speaker="protagonist"');
  });

  it("preserves every paragraph and action in a long mixed narrative", () => {
    const source =
      "Assim que as portas do elevador se fecharam.\n\n*Eu me abaixei.*\n\n“Vamos pra sala?”\n\n[Não posso contar.]\n\nOs quatro chegaram antes de mim.";
    const result = serializeUserMessageForModel(source);
    expect(result).toBe(
      `<USER_NARRATIVE role="user" source="observable">\n${source}\n</USER_NARRATIVE>`,
    );
    expect(result).not.toContain("<MENTAL_SPEECH");
    expect(result.indexOf("elevador")).toBeLessThan(result.indexOf("Os quatro chegaram"));
  });

  it("does not transform actions into private thoughts or bracketed text into memory", () => {
    const source = "*Ela entrou na sala.*\n[pensamento]Preciso ir.[/pensamento]";
    expect(serializeUserMessageForModel(source)).toContain("*Ela entrou na sala.*");
    expect(serializeUserMessageForModel(source)).not.toContain("Preciso ir.");
    expect(serializeUserMessageForModel(source)).not.toContain("<MEMORY_OR_DREAM");
  });

  it("keeps only the spoken line from the reported mixed message", () => {
    const source =
      '"Wow, estou honrada pelo novo título."\n[pensamento]Barco afundando? Quero sair daqui o mais rápido possível.[/pensamento]';
    expect(withoutUserThoughts(source)).toBe('"Wow, estou honrada pelo novo título."\n');
    expect(serializeUserMessageForModel(source)).not.toContain("Quero sair");
  });

  it("preserves ordered visible text around multiple marked blocks", () => {
    expect(
      withoutUserThoughts(
        "A [pensamento]segredo[/pensamento] B {thought]privado{/THOUGHT] C <MENTAL_SPEECH>oculto</MENTAL_SPEECH> D <MEMORY_OR_DREAM>sonho</MEMORY_OR_DREAM> E",
      ),
    ).toBe("A  B  C  D  E");
  });

  it("fails closed on nested, unclosed and orphaned markers", () => {
    expect(withoutUserThoughts("A [pensamento]segredo [thought]mais[/thought] ainda secreto")).toBe(
      "A ",
    );
    expect(withoutUserThoughts("segredo sem abertura{/pensamento] B")).toBe(" B");
    expect(withoutUserThoughts("A [pensamento]segredo[/pensamento] B")).toBe("A  B");
  });

  it("uses the same neutral continuation for any thought-only turn", () => {
    const first = serializeUserMessageForModel("[pensamento]Quero fugir.[/pensamento]");
    expect(first).toBe(serializeUserMessageForModel("[pensamento]Quero ficar.[/pensamento]"));
    expect(first).toContain(NO_OBSERVABLE_USER_INPUT);
    expect(first).not.toContain("Quero");
  });

  it("leaves empty content unchanged for API validation", () => {
    expect(serializeUserMessageForModel("   ")).toBe("   ");
  });
});
