import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { Catalog } from "@/components/character-catalog";
import type { CharacterSummary } from "@/lib/characters";

const characters = vi.hoisted(
  () =>
    [
      {
        id: "own-character",
        user_id: "owner",
        name: "Cassian",
        avatar: "C",
        image_url: "",
        gender: "",
        tags: [],
        description: "Cavaleiro",
        opening_scene: "",
        created_at: "",
      },
      {
        id: "preset-character",
        user_id: null,
        name: "Luna",
        avatar: "L",
        image_url: "",
        gender: "",
        tags: [],
        description: "",
        opening_scene: "",
        created_at: "",
      },
    ] satisfies CharacterSummary[],
);

vi.mock("@tanstack/react-router", () => ({
  useRouteContext: () => ({ user: { id: "owner" } }),
  Link: ({
    to,
    params,
    children,
    ...props
  }: {
    to: string;
    params?: { id: string };
    children?: ReactNode;
    "aria-label"?: string;
    className?: string;
  }) => (
    <a href={to.replace("$id", params?.id ?? "")} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useSuspenseQuery: () => ({ data: characters }),
  useQuery: () => ({ data: [], isPending: false }),
  useQueryClient: () => ({}),
}));
vi.mock("@/lib/character-portraits", () => ({ useCharacterImage: () => "" }));
vi.mock("@/components/chat-rail", () => ({ ChatRail: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

describe("Character catalog edit shortcut", () => {
  it("offers separate edit and chat links for an owned character on the Characters tab", () => {
    render(<Catalog mineOnly />);
    const card = screen.getByRole("article");
    expect(within(card).getByRole("link", { name: "Editar Cassian" })).toHaveAttribute(
      "href",
      "/characters/own-character/edit",
    );
    expect(within(card).getByRole("link", { name: "Abrir Cassian" })).toHaveAttribute(
      "href",
      "/chat/own-character",
    );
    expect(screen.queryByRole("link", { name: "Editar Luna" })).not.toBeInTheDocument();
  });

  it("does not change the home catalog", () => {
    render(<Catalog />);
    expect(screen.getByRole("link", { name: "Abrir Luna" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Editar/ })).not.toBeInTheDocument();
  });
});
