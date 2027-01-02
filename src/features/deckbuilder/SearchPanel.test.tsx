import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { SearchPanel } from "@/features/deckbuilder/SearchPanel";
import { useDeck } from "@/stores/deck";
import { useCollection } from "@/stores/collection";
import { collectionKey } from "@/lib/collection";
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
    useCollection.setState({ entries: [], loaded: true, loading: false });
  });

  /** Voce di collezione per una stampa (chiave derivata come in produzione). */
  function owned(name: string, setCode: string, collectorNumber: string, qty = 1) {
    return {
      key: collectionKey(name, setCode, collectorNumber),
      name,
      setCode,
      collectorNumber,
      qty,
      addedAt: "",
    };
  }

  it("risultati: badge 'in collezione' per stampa esatta, 'altra stampa' se solo altro set", async () => {
    seedCommander();
    useCollection.setState({
      entries: [
        owned("Dragon A", "ltr", "1", 2), // stampa esatta del risultato x1
        owned("Zombie C", "neo", "7", 1), // stessa carta di x3, ma altra stampa
      ],
      loaded: true,
      loading: false,
    });
    render(<SearchPanel />, { wrapper });
    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "dragon" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    const tile = await screen.findByTestId("hit-x1", {}, { timeout: 4000 });
    // badge sulla tile: stampa esatta con quantità
    expect(screen.getByTestId("hit-owned-x1")).toHaveTextContent("✓ collezione ×2");
    expect(tile).toContainElement(screen.getByTestId("hit-owned-x1"));
    // carta posseduta solo in un'altra stampa: badge ambra
    expect(screen.getByTestId("hit-owned-other-x3")).toHaveTextContent("✓ altra stampa");
    expect(screen.queryByTestId("hit-owned-x3")).toBeNull();
    // non posseduta: nessun badge
    expect(screen.queryByTestId("hit-owned-x2")).toBeNull();
    expect(screen.queryByTestId("hit-owned-other-x2")).toBeNull();
    // preview inline: stato in collezione della carta in evidenza
    expect(screen.getByTestId("hit-preview-owned")).toHaveTextContent("✓ In collezione · 2 copie");
  });

  it("ricerca avanzata: i risultati mostrano lo stato in collezione", async () => {
    seedCommander();
    useCollection.setState({
      entries: [owned("Dragon A", "ltr", "1", 1)],
      loaded: true,
      loading: false,
    });
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByText("Ricerca avanzata"));
    fireEvent.change(screen.getByTestId("adv-type"), { target: { value: "creature" } });
    fireEvent.click(screen.getByTestId("adv-search"));
    await screen.findByTestId("hit-x1", {}, { timeout: 4000 });
    expect(screen.getByTestId("hit-owned-x1")).toHaveTextContent("✓ collezione");
    expect(screen.getByTestId("hit-owned-x1")).not.toHaveTextContent("×");
    expect(screen.queryByTestId("hit-owned-x2")).toBeNull();
  });

  it("consigliati: badge in collezione anche nella Top EDHREC", async () => {
    seedCommander();
    useCollection.setState({
      entries: [owned("Dragon A", "ltr", "1", 3), owned("Elf B", "mom", "5", 1)],
      loaded: true,
      loading: false,
    });
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByRole("tab", { name: "Consigliati" }));
    await screen.findByTestId("hit-x1", {}, { timeout: 3000 });
    expect(screen.getByTestId("hit-owned-x1")).toHaveTextContent("✓ collezione ×3");
    // Elf B è nella Top ma in un'altra stampa
    expect(screen.getByTestId("hit-owned-other-x2")).toHaveTextContent("✓ altra stampa");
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

  it("standalone: tutta la larghezza, 4 colonne risultati e 5 nei consigliati", async () => {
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

    // Consigliati EDHREC: 5 per fila
    fireEvent.click(screen.getByRole("tab", { name: "Consigliati" }));
    const recTile = await screen.findByTestId("hit-x2", {}, { timeout: 3000 });
    expect(recTile.closest(".grid")?.className).toContain("grid-cols-5");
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
    // mazzo Commander: solo carte giocabili (legali + identità del comandante RG)
    expect(searchCall).toContain("f%3Acommander");
    expect(searchCall).toContain("id%3C%3Drg");
    expect(searchCall).toContain("q=dragon");
    expect(searchCall).toContain("order=edhrec");
  });

  it("modale avanzata: tipo + colori + ordinamento", async () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });

    fireEvent.click(screen.getByText("Ricerca avanzata"));
    expect(screen.getByTestId("adv-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("adv-info"));
    expect(screen.getByTestId("adv-legend")).toHaveTextContent(/Colore carta/i);
    expect(screen.getByTestId("adv-legend")).toHaveTextContent(/Karakas/);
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
    expect(searchCall).toContain("f%3Acommander");
    expect(searchCall).toContain("id%3C%3Drg");
  });

  it("ricerca avanzata: Karakas resta filtrata da f:commander automatico", async () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByText("Ricerca avanzata"));
    fireEvent.change(screen.getByTestId("adv-text"), { target: { value: "Karakas" } });
    fireEvent.change(screen.getByTestId("adv-type"), { target: { value: "land" } });
    fireEvent.click(screen.getByTestId("adv-legendary"));
    fireEvent.click(screen.getByTestId("adv-identity-W"));
    fireEvent.click(screen.getByTestId("adv-search"));
    expect(await screen.findByTestId("hit-x1", {}, { timeout: 4000 })).toBeInTheDocument();
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map((c) => c[0] ?? "");
    const searchCall = calls.filter((u) => u.includes("/cards/search")).pop() ?? "";
    expect(searchCall).toContain("t%3Alegendary");
    expect(searchCall).toContain("t%3Aland");
    expect(searchCall).toContain("id%3C%3Dw");
    expect(searchCall).toContain("Karakas");
    expect(searchCall).toContain("f%3Acommander");
    expect(searchCall).toContain("id%3C%3Drg");
  });

  it("ricerca avanzata: tipo effettivo (es. phyrexian) + colori del comandante", async () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByText("Ricerca avanzata"));
    fireEvent.change(screen.getByTestId("adv-type-line"), { target: { value: "Phyrexian Cleric" } });
    fireEvent.click(screen.getByTestId("adv-color-B"));
    // il comandante nel mock ha identità RG: il bottone compila l'identità
    const cmdBtn = await screen.findByTestId("adv-commander-identity", {}, { timeout: 3000 });
    expect(cmdBtn).toHaveTextContent("GR");
    fireEvent.click(cmdBtn);
    fireEvent.click(screen.getByTestId("adv-search"));
    expect(await screen.findByTestId("hit-x1", {}, { timeout: 4000 })).toBeInTheDocument();
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map((c) => c[0] ?? "");
    const searchCall = calls.filter((u) => u.includes("/cards/search")).pop() ?? "";
    expect(searchCall).toContain("t%3Aphyrexian");
    expect(searchCall).toContain("t%3Acleric");
    expect(searchCall).toContain("c%3Ab");
    // identità = dentro i colori del comandante (subset), non "contiene R e G"
    expect(searchCall).toContain("id%3C%3Drg");
    expect(searchCall).not.toContain("id%3Ar+id%3Ag");
  });

  it("risultati ricerca: esclude le carte già nel mazzo e si aggiorna dopo l'aggiunta", async () => {
    seedCommander();
    useDeck.getState().add({
      name: "Dragon A",
      qty: 1,
      zone: "main",
      provider: "scryfall",
      hasBack: false,
    });
    render(<SearchPanel />, { wrapper });
    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "dragon" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    // Dragon A è già nel mazzo: nascosto, restano gli altri risultati
    expect(await screen.findByTestId("hit-x2", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByTestId("hit-x1")).toBeNull();
    expect(screen.getByText(/1 già nel mazzo esclusa/)).toBeInTheDocument();

    // aggiungo Elf B dai risultati: sparisce subito dalla lista
    const tile = screen.getByTestId("hit-x2");
    const addBtn = tile.querySelector('button[aria-label="Aggiungi Elf B alla lista"]');
    expect(addBtn).not.toBeNull();
    fireEvent.click(addBtn as HTMLElement);
    await waitFor(() => expect(screen.queryByTestId("hit-x2")).toBeNull());
    expect(screen.getByText(/2 già nel mazzo escluse/)).toBeInTheDocument();
  });

  it("risultati ricerca: se tutte le carte trovate sono nel mazzo lo dice", async () => {
    useDeck.getState().hydrate([]);
    useDeck.getState().add({
      name: "Dragon A",
      qty: 1,
      zone: "main",
      provider: "scryfall",
      hasBack: false,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        status: 200,
        ok: true,
        json: async () => ({
          data: [hit("x1", "Dragon A", ["R"])],
          total_cards: 1,
          has_more: false,
        }),
      })),
    );
    render(<SearchPanel />, { wrapper });
    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "dragon" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    const empty = await screen.findByTestId("search-empty", {}, { timeout: 4000 });
    expect(empty).toHaveTextContent("1 carta già nel mazzo esclusa.");
  });

  it("ricerca avanzata: bicolore nell'identità del comandante", async () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByText("Ricerca avanzata"));
    fireEvent.change(screen.getByTestId("adv-type"), { target: { value: "artifact" } });
    const cmdBtn = await screen.findByTestId("adv-commander-identity", {}, { timeout: 3000 });
    fireEvent.click(cmdBtn);
    fireEvent.change(screen.getByTestId("adv-color-mode"), { target: { value: "two" } });
    expect(screen.getByText(/Conteggio colori attivo/i)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("adv-search"));
    expect(await screen.findByTestId("hit-x1", {}, { timeout: 4000 })).toBeInTheDocument();
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map(
      (c) => c[0] ?? "",
    );
    const searchCall = calls.filter((u) => u.includes("/cards/search")).pop() ?? "";
    expect(searchCall).toContain("t%3Aartifact");
    expect(searchCall).toContain("c%3D2");
    expect(searchCall).toContain("id%3C%3Drg");
    expect(searchCall).toContain("f%3Acommander");
  });

  it("Aragorn WURG: esclude automaticamente le carte nere dall'identità", async () => {
    useDeck.getState().hydrate([
      {
        id: "cmd-aragorn",
        name: "Aragorn, the Uniter",
        qty: 1,
        zone: "commander",
        provider: "scryfall",
        hasBack: false,
        sortOrder: 0,
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/cards/named")) {
          return {
            status: 200,
            ok: true,
            json: async () => ({ color_identity: ["W", "U", "R", "G"] }),
          };
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            data: [hit("x1", "Artifact A", ["W"])],
            total_cards: 1,
            has_more: false,
          }),
        };
      }),
    );
    render(<SearchPanel />, { wrapper });
    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "artifact" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    expect(await screen.findByTestId("hit-x1", {}, { timeout: 4000 })).toBeInTheDocument();
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map(
      (c) => c[0] ?? "",
    );
    const searchCalls = calls.filter((u) => u.includes("/cards/search"));
    expect(searchCalls.length).toBeGreaterThan(0);
    for (const call of searchCalls) {
      expect(call).toContain("f%3Acommander");
      expect(call).toContain("id%3C%3Dwurg");
      // nessun vincolo che ammetta il nero
      expect(call).not.toMatch(/id%3C%3D[^&]*b/i);
    }
    const rules = await screen.findByTestId("search-rules");
    expect(rules).toHaveTextContent("legali Commander");
    expect(rules).toHaveTextContent("WURG");
  });

  it("formato non Commander: applica la legalità del formato senza identità", async () => {
    useProjects.setState({
      projects: [
        {
          id: "p-modern",
          name: "Modern",
          created_at: "",
          updated_at: "",
          manifest: {
            version: 1,
            deck: [],
            print: { ...DEFAULT_PRINT, guides: { ...DEFAULT_PRINT.guides } },
            kind: "deck",
            format: "modern",
          },
        },
      ],
      activeId: "p-modern",
    });
    render(<SearchPanel />, { wrapper });
    fireEvent.change(screen.getByTestId("cf-text"), { target: { value: "bolt" } });
    fireEvent.click(screen.getByTestId("cf-search"));
    await screen.findByTestId("hit-x1", {}, { timeout: 4000 });
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map(
      (c) => c[0] ?? "",
    );
    const searchCall = calls.filter((u) => u.includes("/cards/search")).pop() ?? "";
    expect(searchCall).toContain("q=bolt");
    expect(searchCall).toContain("f%3Amodern");
    expect(searchCall).not.toContain("id%3C%3D");
    expect(searchCall).not.toContain("f%3Acommander");
    expect(await screen.findByTestId("search-rules")).toHaveTextContent("legali Modern");
  });

  it("ricerca avanzata: solo i colori selezionati (es. W+U)", async () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByText("Ricerca avanzata"));
    fireEvent.click(screen.getByTestId("adv-color-W"));
    fireEvent.click(screen.getByTestId("adv-color-U"));
    fireEvent.change(screen.getByTestId("adv-color-mode"), { target: { value: "exact" } });
    fireEvent.click(screen.getByTestId("adv-search"));
    expect(await screen.findByTestId("hit-x1", {}, { timeout: 4000 })).toBeInTheDocument();
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map(
      (c) => c[0] ?? "",
    );
    const searchCall = calls.filter((u) => u.includes("/cards/search")).pop() ?? "";
    expect(searchCall).toContain("c%3Dwu");
  });

  it("ricerca avanzata: senza filtri non parte una query vuota", () => {
    seedCommander();
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByText("Ricerca avanzata"));
    fireEvent.click(screen.getByTestId("adv-search"));
    expect(screen.getByTestId("adv-modal")).toBeInTheDocument();
    expect(screen.getByTestId("adv-error")).toHaveTextContent(/almeno un filtro/i);
    const calls = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.map(
      (c) => c[0] ?? "",
    );
    expect(calls.some((u) => u.includes("/cards/search"))).toBe(false);
  });

  it("ricerca avanzata: mostra il motivo dell'errore Scryfall e permette di riprovare", async () => {
    seedCommander();
    let fail = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/cards/named")) {
          return { status: 200, ok: true, json: async () => ({ color_identity: ["R", "G"] }) };
        }
        if (fail) {
          return {
            status: 400,
            ok: false,
            json: async () => ({ details: "Query non valida." }),
          };
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            data: [hit("x1", "Dragon A", ["R"])],
            total_cards: 1,
            has_more: false,
          }),
        };
      }),
    );
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByText("Ricerca avanzata"));
    fireEvent.change(screen.getByTestId("adv-text"), { target: { value: "dragon" } });
    fireEvent.click(screen.getByTestId("adv-search"));
    const err = await screen.findByTestId("search-error", {}, { timeout: 4000 });
    expect(err).toHaveTextContent("Scryfall 400: Query non valida.");
    fail = false;
    fireEvent.click(screen.getByTestId("search-retry"));
    expect(await screen.findByTestId("hit-x1", {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it("consigliati: stessa stampa del deck ignorata e stampe duplicate mostrate una volta", async () => {
    seedCommander();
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
              hit("x2", "Elf B", ["G"]),
              hit("x2b", "Elf B", ["G"]), // stessa stampa (ltr 1) del precedente
              hit("x3", "Zombie C", ["B"]),
            ],
            total_cards: 4,
            has_more: false,
          }),
        };
      }),
    );
    // stessa stampa del consigliato x1 (nome+set+numero) già nel deck
    useDeck.getState().add({
      name: "Dragon A",
      qty: 1,
      zone: "main",
      provider: "scryfall",
      setCode: "LTR",
      collectorNumber: "1",
      hasBack: false,
    });
    render(<SearchPanel />, { wrapper });
    fireEvent.click(screen.getByRole("tab", { name: "Consigliati" }));
    expect(await screen.findByTestId("hit-x2", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByTestId("hit-x1")).toBeNull();
    expect(screen.queryByTestId("hit-x2b")).toBeNull();
  });
});
