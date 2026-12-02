import { describe, expect, it } from "vitest";
import { buildDeckExport } from "@/lib/deckexport";
import type { CardEntry, Zone } from "@/types";

function card(
  name: string,
  qty: number,
  zone: Zone,
  extra: Partial<CardEntry> = {},
): CardEntry {
  return {
    id: `${zone}-${name}`,
    name,
    qty,
    zone,
    provider: "scryfall",
    hasBack: false,
    sortOrder: 0,
    ...extra,
  };
}

const deck: CardEntry[] = [
  card("Atraxa, Praetors' Voice", 1, "commander", { commander: true, setCode: "c16", collectorNumber: "28" }),
  card("Sol Ring", 1, "main", { setCode: "c21", collectorNumber: "263" }),
  card("Arcane Signet", 1, "main"),
  card("Sol Ring", 1, "main", { setCode: "ltc", collectorNumber: "273" }),
  card("Negate", 1, "side"),
  card("Counterspell", 1, "maybe"),
  card("Treasure", 1, "tokens"),
  card("Swamp", 1, "considering"),
  card("Custom", 1, "custom"),
  card("Extra", 1, "extra"),
];

describe("buildDeckExport", () => {
  it("esporta solo main + comandante e consolida i duplicati", () => {
    const r = buildDeckExport(deck, "moxfield");
    expect(r.commanders).toBe(1);
    expect(r.unique).toBe(3);
    expect(r.total).toBe(4);
    expect(r.text).toBe(
      "Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n2 Sol Ring\n1 Arcane Signet\n",
    );
    expect(r.text).not.toContain("Negate");
    expect(r.text).not.toContain("Counterspell");
    expect(r.text).not.toContain("Treasure");
  });

  it("senza comandante usa solo la sezione Deck", () => {
    const r = buildDeckExport([card("Sol Ring", 1, "main")], "moxfield");
    expect(r.text).toBe("Deck\n1 Sol Ring\n");
    expect(r.commanders).toBe(0);
  });

  it("Arena: set e numero quando validi, altrimenti nome nudo", () => {
    const r = buildDeckExport(deck, "arena");
    expect(r.text).toContain("1 Atraxa, Praetors' Voice (C16) 28");
    expect(r.text).toContain("2 Sol Ring (C21) 263");
    expect(r.text).toContain("1 Arcane Signet\n");
    expect(r.missingPrint).toBe(1);
  });

  it("Arena scarta set/numero non validi", () => {
    const r = buildDeckExport(
      [
        card("Card A", 1, "main", { setCode: "SET", collectorNumber: "12★" }),
        card("Card B", 1, "main", { setCode: "SET" }),
      ],
      "arena",
    );
    expect(r.text).toBe("Deck\n1 Card A\n1 Card B\n");
    expect(r.missingPrint).toBe(2);
  });

  it("Arena toglie gli zeri iniziali dal collector numerico", () => {
    const r = buildDeckExport(
      [card("Card A", 1, "main", { setCode: "m10", collectorNumber: "0048" })],
      "arena",
    );
    expect(r.text).toBe("Deck\n1 Card A (M10) 48\n");
    expect(r.missingPrint).toBe(0);
  });

  it("testo semplice: nessuna sezione e comandante in cima", () => {
    const r = buildDeckExport(deck, "plain");
    expect(r.text).toBe(
      "1 Atraxa, Praetors' Voice\n2 Sol Ring\n1 Arcane Signet\n",
    );
    expect(r.text).not.toContain("Commander");
    expect(r.text).not.toContain("Deck");
  });

  it("full: le zone extra e gli MPC ID restano nella modalità completa", () => {
    const full = card("Bolt", 1, "main", { provider: "mpc", providerId: "AAA111AAA111AAA111AAA111AAA111AAAA" });
    const r = buildDeckExport([full, card("Negate", 2, "side")], "full", { withMpcIds: true });
    expect(r.text).toContain("1 Bolt (AAA111AAA111AAA111AAA111AAA111AAAA)");
    expect(r.text).toContain("Sideboard");
    expect(r.text).toContain("2 Negate");
    expect(r.total).toBe(3);
  });

  it("vuoto: testo vuoto e conteggi a zero", () => {
    const r = buildDeckExport([], "moxfield");
    expect(r).toMatchObject({ text: "", total: 0, unique: 0, commanders: 0 });
    expect(buildDeckExport([], "full").text).toBe("");
  });
});
