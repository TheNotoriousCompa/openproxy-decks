import { describe, expect, it } from "vitest";
import { compareDeckCards, sortDeckEntries, type SortMeta } from "@/lib/decksort";
import type { CardEntry } from "@/types";

function card(name: string, sortOrder: number, extra: Partial<CardEntry> = {}): CardEntry {
  return {
    id: `id-${name}`,
    name,
    qty: 1,
    zone: "main",
    provider: "scryfall",
    hasBack: false,
    sortOrder,
    ...extra,
  };
}

const META: Record<string, SortMeta> = {
  Plains: { typeLine: "Basic Land — Plains", colors: [], cmc: 0 },
  "Ghost Quarter": { typeLine: "Land", colors: [], cmc: 0 },
  "Sol Ring": { typeLine: "Artifact", colors: [], cmc: 1 },
  "Llanowar Elves": { typeLine: "Creature — Elf Druid", colors: ["G"], cmc: 1 },
  "Lightning Bolt": { typeLine: "Instant", colors: ["R"], cmc: 1 },
  Counterspell: { typeLine: "Instant", colors: ["U"], cmc: 2 },
  "Dark Ritual": { typeLine: "Instant", colors: ["B"], cmc: 1 },
  "Swords to Plowshares": { typeLine: "Instant", colors: ["W"], cmc: 1 },
  "Wrath of God": { typeLine: "Sorcery", colors: ["W"], cmc: 4 },
  "Azorius Signet": { typeLine: "Artifact", colors: ["W", "U"], cmc: 2 },
  "Golgari Signet": { typeLine: "Artifact", colors: ["B", "G"], cmc: 2 },
  "Mystery Card": { typeLine: "Creature", colorIdentity: ["U"], cmc: 3 },
};

const lookup = (c: CardEntry): SortMeta | undefined => META[c.name];

describe("decksort", () => {
  it("Colore + mana value: W U B R G → multicolore → incolori → terre, poi MV", () => {
    const deck = [
      card("Plains", 0),
      card("Sol Ring", 1),
      card("Llanowar Elves", 2),
      card("Lightning Bolt", 3),
      card("Counterspell", 4),
      card("Dark Ritual", 5),
      card("Swords to Plowshares", 6),
      card("Wrath of God", 7),
      card("Ghost Quarter", 8),
      card("Azorius Signet", 9),
      card("Golgari Signet", 10),
    ];
    const sorted = sortDeckEntries(deck, "colorCmc", lookup).map((c) => c.name);
    expect(sorted).toEqual([
      "Swords to Plowshares",
      "Wrath of God",
      "Counterspell",
      "Dark Ritual",
      "Lightning Bolt",
      "Llanowar Elves",
      "Golgari Signet",
      "Azorius Signet",
      "Sol Ring",
      "Ghost Quarter",
      "Plains",
    ]);
  });

  it("fallback su colorIdentity se colors manca, e carte senza meta in fondo prima delle terre", () => {
    const deck = [card("Mystery Card", 0), card("Plains", 1), card("Senza meta", 2)];
    const sorted = sortDeckEntries(deck, "colorCmc", lookup).map((c) => c.name);
    // Mysteries ha colorIdentity U → gruppo U; "Senza meta" è incolore con cmc infinito.
    expect(sorted).toEqual(["Mystery Card", "Senza meta", "Plains"]);
  });

  it("ordine, nome e quantità restano disponibili per lista e stampa", () => {
    const deck = [
      card("Beta", 1, { qty: 1 }),
      card("Alfa", 0, { qty: 4 }),
      card("Gamma", 2, { qty: 2 }),
    ];
    expect(sortDeckEntries(deck, "order").map((c) => c.name)).toEqual(["Alfa", "Beta", "Gamma"]);
    expect(sortDeckEntries(deck, "name").map((c) => c.name)).toEqual(["Alfa", "Beta", "Gamma"]);
    expect(sortDeckEntries(deck, "qty").map((c) => c.name)).toEqual(["Alfa", "Gamma", "Beta"]);
    expect(compareDeckCards("order")(card("A", 1), card("B", 0))).toBeGreaterThan(0);
  });
});
