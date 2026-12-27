import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { SearchPanel } from "@/features/deckbuilder/SearchPanel";
import { useDeck } from "@/stores/deck";
import { useProjects } from "@/stores/projects";
import { DEFAULT_PRINT } from "@/stores/print";

function wrapper({ children }: { children: ReactNode }): JSX.Element {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function hit(id: string, name: string, identity: string[] = ["R"], typeLine = "Creature", gameChanger = false) {
  return {
    id,
    name,
    set: "ltr",
    set_name: "Test",
    collector_number: "1",
    rarity: "rare",
    cmc: 2,
    type_line: typeLine,
    game_changer: gameChanger,
    colors: identity,
    color_identity: identity,
    edhrec_rank: 100,
    prices: { usd: "0.50" },
    image_uris: { small: `https://img/${id}.jpg`, large: `https://img/${id}.jpg` },
  };
}

function mockFetch(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/cards/named")) {
        return { status: 200, ok: true, json: async () => ({ color_identity: ["R", "G"] }) };
      }
      return {
        status: 200,
        ok: true,
        json: async () => ({
          data: [
            hit("x1", "Dragon A", ["R"]),
            hit("x2", "Elf B", ["G"], "Creature", true),
            hit("x3", "Zombie C", ["B"]),
            hit("x4", "Plains D", ["W"], "Basic Land — Plains"),
          ],
          total_cards: 4,
          has_more: false,
        }),
      };
    }),
  );
}

function seedCommander(): void {
  useDeck.getState().hydrate([
    {
      id: "cmd-1",
      name: "Sauron, the Dark Lord",
      qty: 1,
      zone: "commander",
      provider: "scryfall",
      hasBack: false,
      sortOrder: 0,
    },
  ]);
}

describe("SearchPanel", () => {
  beforeEach(() => {
    mockFetch();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useProjects.setState({ projects: [], activeId: null });
  });

  it("fuori Commander: niente scheda Consigliati né zona Commander nel menu +", async () => {
    seedCommander();
    useProjects.setState({
      projects: [
        {
          id: "p-std",
          name: "Standard",
          created_at: "",
          updated_at: "",
          manifest: {
            version: 1,
            deck: useDeck.getState().deck,
            print: { ...DEFAULT_PRINT, guides: { ...DEFAULT_PRINT.guides } },
            kind: "deck",
            format: "standard",
          },
        },
      ],
      activeId: "p-std",
    });
    render(<SearchPanel standalone />, { wrapper });
    expect(screen.queryByRole("tab", { name: "Consigliati" })).toBeNull();
    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "dragon" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    const tile = await screen.findByTestId("hit-x1", {}, { timeout: 4000 });
    fireEvent.click(tile.querySelector('[data-testid="hit-add-menu-x1"]') as HTMLElement);
    expect(screen.queryByTestId("hit-add-zone-commander")).toBeNull();
    expect(screen.getByTestId("hit-add-zone-main")).toBeInTheDocument();
  });

  it("consigliati: tab dedicata, filtra per identità, terre in fondo, quick-add", async () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });

    // default: ricerca (non i consigliati)
    expect(screen.queryByText(/Top 100 per/)).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Consigliati" }));

    // identità RG: Zombie C (B) escluso; Plains (W) esclusa; terre in fondo
    expect(await screen.findByTestId("hit-x1", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId("hit-x2")).toBeInTheDocument();
    expect(screen.queryByTestId("hit-x3")).toBeNull();
    expect(screen.queryByTestId("hit-x4")).toBeNull();

    fireEvent.click(screen.getByTestId("hit-x1").querySelector("button") as HTMLElement);
    const added = useDeck.getState().deck.find((c) => c.name === "Dragon A");
    expect(added).toBeDefined();
    expect(added?.zone).toBe("main");
    expect(added?.qty).toBe(1);
    // la carta appena aggiunta sparisce subito dai consigliati…
    await waitFor(() => expect(screen.queryByTestId("hit-x1")).toBeNull());
    // …e tornando fuori dal deck torna disponibile tra i consigliati.
    act(() => useDeck.getState().remove(added!.id));
    await waitFor(() => expect(screen.getByTestId("hit-x1")).toBeInTheDocument());
  });

  it("consigliati: esclude le carte già presenti nel deck", async () => {
    seedCommander();
    useDeck.getState().add({
      name: "Dragon A",
      qty: 1,
      zone: "main",
      provider: "scryfall",
      hasBack: false,
    });
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByRole("tab", { name: "Consigliati" }));
    expect(await screen.findByTestId("hit-x2", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByTestId("hit-x1")).toBeNull();
  });

  it("consigliati: filtro 'dentro il bracket' nasconde le Game Changer", async () => {
    seedCommander();
    render(<SearchPanel standalone />, { wrapper });
    fireEvent.click(screen.getByRole("tab", { name: "Consigliati" }));
    // senza filtro: la Game Changer Elf B è visibile
    expect(await screen.findByTestId("hit-x2", {}, { timeout: 3000 })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("recs-bracket-safe"));
    expect(screen.queryByTestId("hit-x2")).toBeNull();
    expect(screen.getByTestId("hit-x1")).toBeInTheDocument();
    expect(screen.getByTestId("recs-bracket-hidden")).toHaveTextContent("1 carta nascosta");
    // togliendo il filtro torna visibile
    fireEvent.click(screen.getByTestId("recs-bracket-safe"));
    expect(screen.getByTestId("hit-x2")).toBeInTheDocument();
  });

  it("standalone: tutta la larghezza, 4 colonne e hover per l'anteprima", async () => {
    seedCommander();
    const onHover = vi.fn();
    render(<SearchPanel standalone onHover={onHover} />, { wrapper });
    expect(screen.getByTestId("search-panel").className).toContain("w-full");
    expect(screen.getByTestId("search-panel").className).not.toContain("w-80");

    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "dragon" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    const tile = await screen.findByTestId("hit-x1", {}, { timeout: 4000 });
    expect(tile.closest(".grid")?.className).toContain("grid-cols-4");
    fireEvent.mouseEnter(tile.querySelector("button") as HTMLElement);
    expect(onHover).toHaveBeenCalledWith(expect.objectContaining({ id: "x1", name: "Dragon A" }));
    // niente preview inline: ci pensa l'isola a destra
    expect(screen.queryByTestId("hit-preview")).toBeNull();
  });

  it("il + apre il menu zone e aggiunge dove scegli", async () => {
    seedCommander();
    render(<SearchPanel standalone />, { wrapper });
    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "dragon" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    const tile = await screen.findByTestId("hit-x1", {}, { timeout: 4000 });
    fireEvent.click(tile.querySelector('[data-testid="hit-add-menu-x1"]') as HTMLElement);
    expect(screen.getByTestId("hit-add-menu")).toBeInTheDocument();
    // le zone offerte seguono quelle del deck
    expect(screen.getByTestId("hit-add-zone-main")).toHaveTextContent("Main Deck");
    expect(screen.getByTestId("hit-add-zone-side")).toHaveTextContent("Sideboard");
    expect(screen.getByTestId("hit-add-zone-commander")).toHaveTextContent("Commander");
    fireEvent.click(screen.getByTestId("hit-add-zone-side"));
    const added = useDeck.getState().deck.find((c) => c.name === "Dragon A");
    expect(added?.zone).toBe("side");
    expect(screen.queryByTestId("hit-add-menu")).toBeNull();
  });

  it("barra rapida: invio cerca e mostra risultati", async () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });

    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "dragon" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    expect(await screen.findByTestId("hit-x1", {}, { timeout: 4000 })).toBeInTheDocument();
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map((c) => c[0] ?? "");
    const searchCall = calls.find((u) => u.includes("/cards/search")) ?? "";
    expect(searchCall).toContain("f%3Acommander");
    expect(searchCall).toContain("order=edhrec");
  });

  it("modale avanzata: tipo + colori + ordinamento", async () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });

    fireEvent.click(screen.getByText("Ricerca avanzata"));
    expect(screen.getByTestId("adv-modal")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("adv-type"), { target: { value: "creature" } });
    fireEvent.click(screen.getByTestId("adv-color-R"));
    fireEvent.click(screen.getByTestId("adv-color-G"));
    fireEvent.click(screen.getByTestId("adv-search"));

    expect(await screen.findByTestId("hit-x1", {}, { timeout: 4000 })).toBeInTheDocument();
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map((c) => c[0] ?? "");
    const searchCall = calls.filter((u) => u.includes("/cards/search")).pop() ?? "";
    expect(searchCall).toContain("t%3Acreature");
    expect(searchCall).toContain("c%3Ar");
    expect(searchCall).toContain("c%3Ag");
  });
});
