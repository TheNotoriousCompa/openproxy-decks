import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DeckSubnav } from "@/components/DeckSubnav";
import { useProjects } from "@/stores/projects";
import { useUi } from "@/stores/ui";
import { DEFAULT_PRINT } from "@/stores/print";

describe("DeckSubnav", () => {
  beforeEach(() => {
    useProjects.setState({
      projects: [
        {
          id: "p1",
          name: "Ur Dragon",
          created_at: "",
          updated_at: "",
          manifest: { version: 1, deck: [], print: { ...DEFAULT_PRINT, guides: { ...DEFAULT_PRINT.guides } } },
        },
      ],
      activeId: "p1",
    });
    useUi.getState().setTab("studio");
  });

  it("sotto l'header mostra il progetto attivo con Studio e DeckBuilder", () => {
    render(<DeckSubnav />);
    expect(screen.getByTestId("deck-subnav")).toHaveTextContent("Ur Dragon");
    expect(screen.getByTestId("subnav-studio")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("subnav-deckbuilder")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByTestId("subnav-deckbuilder"));
    expect(useUi.getState().tab).toBe("deckbuilder");
  });

  it("senza progetto attivo non compare", () => {
    useProjects.setState({ projects: [], activeId: null });
    render(<DeckSubnav />);
    expect(screen.queryByTestId("deck-subnav")).toBeNull();
  });

  it("fuori dallo workspace del mazzo (Progetti/Collezione/Impostazioni) non compare", () => {
    useUi.getState().setTab("projects");
    const { rerender } = render(<DeckSubnav />);
    expect(screen.queryByTestId("deck-subnav")).toBeNull();
    useUi.getState().setTab("collection");
    rerender(<DeckSubnav />);
    expect(screen.queryByTestId("deck-subnav")).toBeNull();
    useUi.getState().setTab("settings");
    rerender(<DeckSubnav />);
    expect(screen.queryByTestId("deck-subnav")).toBeNull();
  });
});
