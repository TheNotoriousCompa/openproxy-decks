import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  cheapestUsdFor,
  ensureCheapestPrices,
  pendingCheapestCount,
  subscribeCheapestPrices,
} from "@/services/cheapestPrices";

describe("cheapestPrices", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const q = new URL(url).searchParams.get("q") ?? "";
        const name = /!"([^"]+)"/.exec(q)?.[1] ?? "";
        if (name === "Nessuna Carta") return { status: 404, ok: false, json: async () => ({}) };
        if (name === "Errore") return { status: 500, ok: false, json: async () => ({}) };
        return {
          status: 200,
          ok: true,
          json: async () => ({ data: [{ prices: { usd: name === "Sol Ring" ? "1.45" : "0.31" } }] }),
        };
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("recupera il prezzo minimo della prima stampa e notifica gli aggiornamenti", async () => {
    const updated = vi.fn();
    const unsub = subscribeCheapestPrices(updated);
    ensureCheapestPrices(["Sol Ring", "Night's Whisper", "Forest"]);
    // le terre base non generano richieste
    expect((fetch as unknown as { mock: { calls: string[][] } }).mock.calls.some((c) => String(c[0]).includes("Forest"))).toBe(false);
    await vi.waitFor(() => expect(cheapestUsdFor("Sol Ring")).toBeCloseTo(1.45, 3), { timeout: 3500 });
    await vi.waitFor(() => expect(cheapestUsdFor("Night's Whisper")).toBeCloseTo(0.31, 3), { timeout: 3500 });
    expect(cheapestUsdFor("Forest")).toBeUndefined();
    await vi.waitFor(() => expect(pendingCheapestCount()).toBe(0), { timeout: 3500 });
    expect(updated).toHaveBeenCalled();
    // cache persistente
    expect(localStorage.getItem("proxxied.cheapestUsd.v1")).toContain("sol ring");
    unsub();
  });

  it("gestisce 404/errori senza bloccare la coda", async () => {
    ensureCheapestPrices(["Nessuna Carta", "Errore", "Altro"]);
    await vi.waitFor(() => expect(cheapestUsdFor("Altro")).toBeCloseTo(0.31, 3), { timeout: 4500 });
    await vi.waitFor(() => expect(pendingCheapestCount()).toBe(0), { timeout: 4500 });
  });
});
