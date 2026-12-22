import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  PromptInput,
  PromptInputProvider,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import {
  usePromptInputAttachments,
  usePromptInputController,
  usePromptInputReferencedSources,
} from "@/components/ai-elements/prompt-input-context";

function LocalContextProbe() {
  const attachments = usePromptInputAttachments();
  const references = usePromptInputReferencedSources();
  return (
    <output>
      {attachments.files.length} attachments, {references.sources.length} sources
    </output>
  );
}

function ProviderContextProbe() {
  const { textInput } = usePromptInputController();
  return <output>{textInput.value}</output>;
}

describe("PromptInput context wiring", () => {
  it("supports standalone text submission and local attachment and source contexts", async () => {
    const onSubmit = vi.fn();
    render(
      <PromptInput onSubmit={onSubmit}>
        <PromptInputTextarea aria-label="Mensagem" />
        <LocalContextProbe />
      </PromptInput>,
    );
    expect(screen.getByText("0 attachments, 0 sources")).toBeInTheDocument();
    const textarea = screen.getByRole("textbox", { name: "Mensagem" });
    fireEvent.change(textarea, { target: { value: "Uma nova cena." } });
    fireEvent.submit(textarea.closest("form")!);
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        { text: "Uma nova cena.", files: [] },
        expect.anything(),
      ),
    );
  });

  it("shares the provider text with the composer and clears it after submission", async () => {
    const onSubmit = vi.fn();
    render(
      <PromptInputProvider initialInput="Rascunho">
        <ProviderContextProbe />
        <PromptInput onSubmit={onSubmit}>
          <PromptInputTextarea aria-label="Mensagem" />
          <LocalContextProbe />
        </PromptInput>
      </PromptInputProvider>,
    );
    const textarea = screen.getByRole("textbox", { name: "Mensagem" });
    expect(textarea).toHaveValue("Rascunho");
    fireEvent.change(textarea, { target: { value: "Continuar história" } });
    expect(screen.getByText("Continuar história", { selector: "output" })).toBeInTheDocument();
    fireEvent.submit(textarea.closest("form")!);
    await waitFor(() => expect(textarea).toHaveValue(""));
    expect(onSubmit).toHaveBeenCalledWith(
      { text: "Continuar história", files: [] },
      expect.anything(),
    );
  });
});
