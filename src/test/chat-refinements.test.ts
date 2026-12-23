import { describe, expect, it } from "vitest";
import { historyMatches, insertThought } from "@/lib/chat-editor";
import {
  hasExplicitAbsence,
  updateScenePresence,
  withoutPrivateThoughts,
  withoutThoughtsAfterDeparture,
} from "@/lib/scene-presence";
import { parseChatPreferences } from "@/lib/chat-preferences";
import { parseCommand, commandMarker } from "@/lib/characters";

describe("Chat refinements", () => {
  it("places explicit private thought markers around the selection without changing other text", () => {
    const result = insertThought("Antes\nSegredo\nDepois", 6, 13);
    expect(result.text).toBe("Antes\n[pensamento]Segredo[/pensamento]\nDepois");
    expect(result.text.slice(result.start, result.end)).toBe("Segredo");
    expect(insertThought("", 0, 0).text).toBe("[pensamento][/pensamento]");
    expect(insertThought("[pensamento]Já[/pensamento]", 13, 13).text).toBe(
      "[pensamento]Já[/pensamento]",
    );
  });
  it("searches case and accent independently", () => {
    expect(historyMatches("A COROA est\u00e1 no sal\u00e3o", "salao")).toBe(true);
    expect(historyMatches("Coroa", "castelo")).toBe(false);
  });
  it("recognizes continuation as a distinct command", () => {
    expect(parseCommand(commandMarker("continue"))?.id).toBe("continue");
    expect(parseCommand(commandMarker("advance"))?.id).toBe("advance");
  });
  it("retains explicit absence until a user-established return", () => {
    const history = [
      { role: "user", content: "*Cassian Raven saiu do quarto.*" },
      { role: "assistant", content: "Cassian voltou." },
      { role: "user", content: "Converso com Serena." },
    ];
    expect(hasExplicitAbsence("Cassian Raven", history)).toBe(true);
    expect(
      hasExplicitAbsence("Cassian Raven", [
        ...history,
        { role: "user", content: "Cassian voltou." },
      ]),
    ).toBe(false);
  });
  it("does not confuse thoughts, quotations, negation or leaving together with absence", () => {
    for (const text of [
      "[pensamento]Cassian saiu.[/pensamento]",
      "{pensamento]Cassian saiu.{/pensamento]",
      '"Cassian saiu."',
      "Cassian não saiu.",
      "Se Cassian saiu.",
      "Cassian saiu comigo.",
    ])
      expect(updateScenePresence("Cassian Raven", text)).not.toBe("absent");
    expect(updateScenePresence("Cassian Raven", "Cassian estava em outro cômodo.")).toBe("absent");
  });
  it("honors an explicit departure in a preceding assistant turn and in the same reply", () => {
    expect(
      hasExplicitAbsence("Cassian Raven", [
        { role: "assistant", content: "Cassian saiu da sala." },
        { role: "user", content: "Falo com Serena." },
      ]),
    ).toBe(true);
    expect(
      withoutThoughtsAfterDeparture(
        "Cassian Raven",
        "[pensamento]Antes.[/pensamento]\nCassian saiu da sala.\n[pensamento]Fora.[/pensamento]\nSerena falou.",
      ),
    ).toBe("[pensamento]Antes.[/pensamento]\n\nCassian saiu da sala.\n\nSerena falou.");
    expect(updateScenePresence("Cassian Raven", "Cassian saiu do carro.")).toBe("unknown");
    expect(updateScenePresence("Cassian Raven", "Cassian não está na cena.")).toBe("absent");
  });
  it("drops only marked thoughts while retaining the narrative", () => {
    expect(withoutPrivateThoughts("Antes.\n[pensamento]Privado.[/pensamento]\nDepois.")).toBe(
      "Antes.\n\nDepois.",
    );
    expect(withoutPrivateThoughts("Antes.\n\nDepois.")).toBe("Antes.\n\nDepois.");
  });
  it("filters malformed thought blocks when disabled or the character has departed", () => {
    expect(withoutPrivateThoughts("Antes.\n[pensamento]Privado.{/pensamento]\nDepois.")).toBe(
      "Antes.\n\nDepois.",
    );
    expect(
      withoutThoughtsAfterDeparture(
        "Lucius Veyrath",
        "*Lucius saiu da sala.*\n{pensamento]Não posso ficar.{/pensamento]\nA porta fechou.",
      ),
    ).toBe("*Lucius saiu da sala.*\n\nA porta fechou.");
  });
  it("preserves an explicit none and valid conversation modes without trusting invalid input", () => {
    expect(
      parseChatPreferences({
        persona: "none",
        knowledge: "established",
        supporting: "participative",
        thoughts: false,
        provider: "groq",
      }),
    ).toMatchObject({
      persona: "none",
      knowledge: "established",
      supporting: "participative",
      thoughts: false,
      provider: "groq",
    });
    expect(
      parseChatPreferences({
        persona: "bad",
        knowledge: "invalid",
        supporting: "invalid",
        provider: "bad",
      }),
    ).toMatchObject({
      persona: null,
      knowledge: "cautious",
      supporting: "balanced",
      provider: "auto",
    });
  });
});
