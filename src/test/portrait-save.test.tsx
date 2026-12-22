import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: mocks.from } },
}));
vi.mock("@/lib/private-portraits", () => ({
  usePrivatePortrait: () => "",
  portraitReference: (bucket: string, path: string) => `storage:${bucket}/${path}`,
}));
import { CharacterForm } from "@/components/CharacterForm";
import { saveWithPortrait } from "@/lib/portrait-save";

const userId = "90000000-0000-4000-8000-000000000001";
const image = () => new File(["image"], "photo.png", { type: "image/png" });
const imgUrl = "blob:fixture";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.from.mockReturnValue({ upload: mocks.upload, remove: mocks.remove });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => imgUrl) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
});
describe("staged character photos", () => {
  it("does not upload abandoned or invalid forms and releases preview on unmount", () => {
    const submit = vi.fn();
    const { container, unmount } = render(
      <CharacterForm userId={userId} submitLabel="Criar" onSubmit={submit} />,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [image()] },
    });
    expect(screen.getByAltText("Foto do personagem").getAttribute("src")).toBe(imgUrl);
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(imgUrl);
  });
  it("uploads a selected image only on valid save and passes its private reference", async () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <CharacterForm
        userId={userId}
        submitLabel="Criar"
        onSubmit={submit}
        initial={{ name: "Character" }}
      />,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [image()] },
    });
    expect(mocks.upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    const path = mocks.upload.mock.calls[0]![0];
    expect(path).toMatch(new RegExp("^" + userId + "/.*\\.png$"));
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ image_url: `storage:character-photos/${path}` }),
    );
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("loads and saves private narrative fields independently", async () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    render(
      <CharacterForm
        userId={userId}
        submitLabel="Salvar"
        onSubmit={submit}
        initial={{
          name: "Cassian",
          hidden_truth: "A verdade antiga",
          story_rules: "Uma etapa por turno",
        }}
      />,
    );
    expect(screen.getByLabelText("Verdade não revelada")).toHaveValue("A verdade antiga");
    expect(screen.getByLabelText("Regras da história")).toHaveValue("Uma etapa por turno");
    fireEvent.change(screen.getByLabelText("Verdade não revelada"), {
      target: { value: "Novo segredo" },
    });
    fireEvent.change(screen.getByLabelText("Regras da história"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith(
        expect.objectContaining({
          hidden_truth: "Novo segredo",
          story_rules: "",
        }),
      ),
    );
  });
  it("does not upload a removed selection", async () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <CharacterForm
        userId={userId}
        submitLabel="Criar"
        onSubmit={submit}
        initial={{ name: "Character" }}
      />,
    );
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [image()] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Remover foto" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ image_url: "" })),
    );
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
describe("portrait storage compensation", () => {
  it("removes only the newly uploaded path after a confirmed database rejection", async () => {
    const error = { code: "23514" };
    await expect(
      saveWithPortrait(image(), "existing", userId, "persona-photos", async () => {
        throw error;
      }),
    ).rejects.toEqual(error);
    expect(mocks.remove).toHaveBeenCalledWith([mocks.upload.mock.calls[0]![0]]);
  });
  it("does not delete a potentially referenced object after a lost response", async () => {
    const error = new Error("network unavailable");
    await expect(
      saveWithPortrait(image(), "existing", userId, "character-photos", async () => {
        throw error;
      }),
    ).rejects.toEqual(error);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("never calls the write after upload failure", async () => {
    mocks.upload.mockResolvedValue({ error: { message: "failure" } });
    const persist = vi.fn();
    await expect(
      saveWithPortrait(image(), "existing", userId, "character-photos", persist),
    ).rejects.toThrow("Não foi possível enviar");
    expect(persist).not.toHaveBeenCalled();
  });
  it("keeps existing photo references without touching storage", async () => {
    const persist = vi.fn().mockResolvedValue("ok");
    await expect(
      saveWithPortrait(null, "existing", userId, "character-photos", persist),
    ).resolves.toBe("ok");
    expect(persist).toHaveBeenCalledWith("existing");
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
