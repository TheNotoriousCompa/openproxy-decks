import { describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { DeckBuilderView } from "@/features/deckbuilder/DeckBuilderView";
import { enrichWithArtwork } from "@/services/artwork";
import { useDeck } from "@/stores/deck";
import { useProjects } from "@/stores/projects";
import { useCollection } from "@/stores/collection";

vi.mock("@/services/artwork", () => ({
  enrichWithArtwork: vi.fn(),
}));

vi.mock("@/services/images", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/images")>();
  return { ...actual, persistPatch: vi.fn(async (patch: unknown) => patch) };
});

function wrapper({ children }: { children: ReactNode }): JSX.Element {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("DeckBuilder: stato caricamento print mancanti", () => {
  it("mostra loader pixel verde a sinistra di Carico print e poi l'esito", async () => {
    localStorage.clear();
    useProjects.setState({ projects: [], activeId: "fill-proj" });
    useCollection.setState({ entries: [], loaded: true, loading: false });
    useDeck.getState().hydrate([
      {
        id: "fill-1",
        name: "Fellwar Stone",
        qty: 1,
        zone: "main",
        provider: "custom",
        setCode: "DMC",
        collectorNumber: "182",
        hasBack: false,
        sortOrder: 1,
      },
    ]);
    let finish!: (value: {
      enriched: number;
      missing: string[];
      fellBack: number;
      fromPsilosX: number;
    }) => void;
    const pending = new Promise<{
      enriched: number;
      missing: string[];
      fellBack: number;
      fromPsilosX: number;
    }>((resolve) => {
      finish = resolve;
    });
    vi.mocked(enrichWithArtwork).mockImplementationOnce(async (items, opts) => {
      expect(opts.preferPsilosX).toBe(true);
      expect(items.map((i) => i.name)).toEqual(["Fellwar Stone"]);
      expect(items[0]).toMatchObject({ setCode: "DMC", collectorNumber: "182" });
      opts.onProgress?.({ done: 0, total: 1, current: "Ricerca stampe PsilosX…" });
      return pending;
    });

    render(<DeckBuilderView />, { wrapper });

    const status = await screen.findByTestId("db-fill-prints-status");
    await waitFor(() => expect(status).toHaveTextContent("Cerco stampe PsilosX…"));
    expect(status.className).toContain("text-emerald-400");
    expect(status.querySelector(".px-loader-green.px-loader-sm")).not.toBeNull();
    expect(status.querySelectorAll(".px-loader > span")).toHaveLength(16);

    act(() => {
      vi.mocked(enrichWithArtwork).mock.calls[0]?.[1].onProgress?.({
        done: 1,
        total: 1,
        current: "Fellwar Stone",
      });
    });
    expect(status).toHaveTextContent("Carico print 1/1…");
    expect(status.querySelector(".px-loader-green")).not.toBeNull();

    await act(async () => {
      finish({ enriched: 1, missing: [], fellBack: 0, fromPsilosX: 1 });
      await pending;
    });
    await waitFor(() => expect(status).toHaveTextContent("1 print caricate"));
    expect(status.className).toContain("text-neutral-400");
    expect(status.querySelector(".px-loader")).toBeNull();
  });

  it("non riavvia il caricamento quando una carta viene riempita durante il giro", async () => {
    localStorage.clear();
    useProjects.setState({ projects: [], activeId: "fill-proj-2" });
    useCollection.setState({ entries: [], loaded: true, loading: false });
    useDeck.getState().hydrate([
      { id: "m1", name: "Fellwar Stone", qty: 1, zone: "main", provider: "custom", hasBack: false, sortOrder: 1 },
      { id: "m2", name: "Sol Ring", qty: 1, zone: "main", provider: "custom", hasBack: false, sortOrder: 2 },
    ]);
    vi.mocked(enrichWithArtwork).mockClear();
    let finish!: (value: {
      enriched: number;
      missing: string[];
      fellBack: number;
      fromPsilosX: number;
    }) => void;
    const pending = new Promise<{
      enriched: number;
      missing: string[];
      fellBack: number;
      fromPsilosX: number;
    }>((resolve) => {
      finish = resolve;
    });
    vi.mocked(enrichWithArtwork).mockImplementationOnce(async () => pending);

    render(<DeckBuilderView />, { wrapper });
    await screen.findByTestId("db-fill-prints-status");
    expect(enrichWithArtwork).toHaveBeenCalledTimes(1);

    // simuliamo il completamento della prima carta: il deck cambia ma il giro resta lo stesso
    act(() => {
      useDeck.getState().applyPatchesSilent([{ id: "m1", patch: { imageFront: "C:/assets/m1.png" } }]);
    });
    await waitFor(() => expect(useDeck.getState().deck[0]?.imageFront).toBe("C:/assets/m1.png"));
    expect(enrichWithArtwork).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("db-fill-prints-status").className).toContain("text-emerald-400");

    await act(async () => {
      finish({ enriched: 2, missing: [], fellBack: 0, fromPsilosX: 2 });
      await pending;
    });
    await waitFor(() => expect(screen.getByTestId("db-fill-prints-status")).toHaveTextContent("2 print caricate"));
  });
});
