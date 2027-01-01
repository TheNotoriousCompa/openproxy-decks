import { describe, expect, it } from "vitest";
import { computeEdhPowerLevel, edhCardImpact } from "@/lib/edhpowerlevel";

describe("EDHPowerLevel: impact carta", () => {
  it("Generous Gift (0.33$, rank 41) → impact 8.27 come sul sito", () => {
    const impact = edhCardImpact({
      name: "Generous Gift",
      qty: 1,
      typeLine: "Instant",
      cmc: 3,
      priceUsd: "0.33",
      edhrecRank: 41,
    });
    expect(impact).toBeCloseTo(8.273333, 3);
  });

  it("terre base: impact fisso 2 a copia", () => {
    expect(
      edhCardImpact({
        name: "Forest",
        qty: 4,
        typeLine: "Basic Land — Forest",
        cmc: 0,
        priceUsd: "0.05",
      }),
    ).toBe(8);
  });

  it("terre non base e MDFC: impact ×0.6; Reserved List: prezzo ×0.2", () => {
    const land = edhCardImpact({
      name: "Command Tower",
      qty: 1,
      typeLine: "Land",
      cmc: 0,
      priceUsd: "1.5",
      edhrecRank: 1,
    });
    const spell = edhCardImpact({
      name: "Spell",
      qty: 1,
      typeLine: "Instant",
      cmc: 0,
      priceUsd: "1.5",
      edhrecRank: 1,
    });
    expect(land).toBeCloseTo(spell * 0.6, 5);
    expect(
      edhCardImpact({
        name: "Bala Ged Recovery // Bala Ged Sanctuary",
        qty: 1,
        typeLine: "Sorcery // Land",
        layout: "modal_dfc",
        cmc: 3,
        priceUsd: "1.5",
        edhrecRank: 1,
      }),
    ).toBeCloseTo(land, 5);

    const normal = edhCardImpact({
      name: "Reserved Card",
      qty: 1,
      typeLine: "Artifact",
      cmc: 1,
      priceUsd: "100",
      edhrecRank: 100,
    });
    const reserved = edhCardImpact({
      name: "Reserved Card",
      qty: 1,
      typeLine: "Artifact",
      cmc: 1,
      priceUsd: "100",
      edhrecRank: 100,
      reserved: true,
    });
    expect(reserved).toBeLessThan(normal);
  });
});

describe("EDHPowerLevel: metriche mazzo", () => {
  it("mazzo 60 magie CMC 2 + 40 terre: medie, tipping, efficiency, score e power", () => {
    const deck = [
      ...Array.from({ length: 60 }, (_, i) => ({
        name: `Artifact ${i + 1}`,
        qty: 1,
        typeLine: "Artifact",
        cmc: 2,
        priceUsd: "1",
        edhrecRank: 1000,
      })),
      { name: "Forest", qty: 40, typeLine: "Basic Land — Forest", cmc: 0, priceUsd: "0.05" },
    ];
    const r = computeEdhPowerLevel(deck);
    expect(r).not.toBeNull();
    expect(r!.lands).toBe(40);
    expect(r!.nonLands).toBe(60);
    expect(r!.averageCmc).toBe(2);
    expect(r!.tippingPoint).toBe(2);
    // g = (2 + 2) / 2 = 2 → Ce = (6 - 2) / (6 - 1.75) = 0.941176
    expect(r!.efficiency).toBeCloseTo(9.4118, 3);
    const perCard = 1.75 + (5.25 + 700 / 900); // prezzo 1$ + rank 1000
    const impact = 60 * perCard + 80; // + 40 terre base × 2
    expect(r!.impact).toBeCloseTo(impact, 3);
    expect(r!.score).toBeCloseTo(impact * (0.65 + 0.45 * 0.941176), 1);
    // score ~587 → power ~7.13 sulla curva [.., 560, 760, ..]
    expect(r!.powerLevel).toBeGreaterThan(7);
    expect(r!.powerLevel).toBeLessThan(7.5);
  });

  it("applica gli override EDHPowerLevel: prezzo (Sol Ring ×8), commander impact e CMC gratis", () => {
    // Sol Ring: prezzo base ×8 prima della curva (equivale a una carta da 8× prezzo)
    const sol = edhCardImpact({ name: "Sol Ring", qty: 1, typeLine: "Artifact", cmc: 1, priceUsd: "2", edhrecRank: 1 });
    const plain = edhCardImpact({ name: "Plain Rock", qty: 1, typeLine: "Artifact", cmc: 1, priceUsd: "16", edhrecRank: 1 });
    expect(sol).toBeCloseTo(plain, 5);

    // Kinnan comandante: impact ×4
    const kinCard = { name: "Kinnan, Bonder Prodigy", qty: 1, typeLine: "Legendary Creature", cmc: 2, priceUsd: "1", edhrecRank: 100 };
    expect(edhCardImpact({ ...kinCard, commander: true })).toBeCloseTo(edhCardImpact(kinCard) * 4, 5);

    // CMC override: Fierce Guardianship conta sempre come CMC 0 (gratis se controlli un comandante)
    const deck = computeEdhPowerLevel([
      { name: "Fierce Guardianship", qty: 1, typeLine: "Instant", cmc: 3, priceUsd: "10", edhrecRank: 10 },
      { name: "Counterspell", qty: 1, typeLine: "Instant", cmc: 2, priceUsd: "1", edhrecRank: 100 },
      { name: "Island", qty: 98, typeLine: "Basic Land — Island", cmc: 0 },
    ]);
    expect(deck!.averageCmc).toBeCloseTo(1, 2); // (0 + 2) / 2
  });

  it("mazzo senza carte non-terra o vuoto → null", () => {
    expect(computeEdhPowerLevel([])).toBeNull();
    expect(
      computeEdhPowerLevel([{ name: "Forest", qty: 100, typeLine: "Basic Land — Forest" }]),
    ).toBeNull();
  });
});
