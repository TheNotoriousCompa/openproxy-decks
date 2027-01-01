import { describe, expect, it } from "vitest";
import {
  computeBracket,
  isExtraTurn,
  isMassLandDenial,
  isPermanentFastManaCard,
  BRACKET_LABEL,
} from "@/lib/bracket";

const card = (
  name: string,
  over: Partial<{
    qty: number;
    gameChanger: boolean;
    permanentFastMana: boolean;
    extraTurn: boolean;
    massLandDenial: boolean;
  }> = {},
) => ({
  name,
  qty: 1,
  ...over,
});

describe("segnali bracket", () => {
  it("mass land denial: nomi noti e pattern oracle", () => {
    expect(isMassLandDenial("Armageddon")).toBe(true);
    expect(isMassLandDenial("Blood Moon")).toBe(true);
    expect(isMassLandDenial("Boom // Bust")).toBe(true);
    expect(isMassLandDenial("Unknown Card", "Destroy all lands.")).toBe(true);
    expect(isMassLandDenial("Unknown Card", "Nonbasic lands are Mountains.")).toBe(true);
    expect(isMassLandDenial("Sol Ring", "{T}: Add {C}{C}.")).toBe(false);
    expect(isMassLandDenial("Rampant Growth", "Search your library for a basic land card.")).toBe(false);
  });

  it("turni extra: testo esatto, anche multipli", () => {
    expect(isExtraTurn("Take an extra turn after this one.")).toBe(true);
    expect(isExtraTurn("Take two extra turns after this one.")).toBe(true);
    expect(isExtraTurn("Target player takes an extra turn after this one.")).toBe(true);
    expect(isExtraTurn("Draw a card.")).toBe(false);
    expect(isExtraTurn(undefined)).toBe(false);
  });

  it("Permanent Fast Mana: le 12 carte ufficiali (anche con apostrofi/maiuscole)", () => {
    expect(isPermanentFastManaCard("Ancient Tomb")).toBe(true);
    expect(isPermanentFastManaCard("Gaea's Cradle")).toBe(true);
    expect(isPermanentFastManaCard("GAEA’S CRADLE")).toBe(true);
    expect(isPermanentFastManaCard("Mox Opal")).toBe(true);
    expect(isPermanentFastManaCard("Sol Ring")).toBe(false);
    expect(isPermanentFastManaCard("Chrome Mox")).toBe(true);
  });
});

describe("computeBracket — regole 14 dicembre 2026", () => {
  it("0 Game Changer → Bracket 2 Battlecruiser", () => {
    const r = computeBracket([card("Sol Ring"), card("Counterspell")]);
    expect(r.bracket).toBe(2);
    expect(r.gcCount).toBe(0);
    expect(r.reasons[0]).toContain("0 Game Changer");
  });

  it("1–3 Game Changer non fast mana → Bracket 3 Clash", () => {
    const r = computeBracket([card("Rhystic Study", { gameChanger: true }), card("Sol Ring")]);
    expect(r.bracket).toBe(3);
    expect(r.gcCount).toBe(1);
    expect(r.gameChangers).toEqual([{ name: "Rhystic Study", qty: 1 }]);
    expect(r.fastManaCount).toBe(0);

    const three = computeBracket([
      card("A", { gameChanger: true }),
      card("B", { gameChanger: true }),
      card("C", { gameChanger: true }),
    ]);
    expect(three.bracket).toBe(3);
  });

  it("4–6 Game Changer → Bracket 4 High-Power; 7+ → Bracket 5 Unlimited", () => {
    const four = computeBracket([
      card("A", { gameChanger: true }),
      card("B", { gameChanger: true }),
      card("C", { gameChanger: true }),
      card("D", { gameChanger: true }),
    ]);
    expect(four.bracket).toBe(4);
    expect(four.reasons[0]).toContain("massimo 3");

    const six = computeBracket(
      ["A", "B", "C", "D", "E", "F"].map((name) => card(name, { gameChanger: true })),
    );
    expect(six.bracket).toBe(4);
    expect(six.gcCount).toBe(6);

    const seven = computeBracket(
      ["A", "B", "C", "D", "E", "F", "G"].map((name) => card(name, { gameChanger: true })),
    );
    expect(seven.bracket).toBe(5);
    expect(seven.reasons[0]).toContain("massimo 6");
  });

  it("Permanent Fast Mana vietata nel Bracket 3: una sola → Bracket 4 (anche senza flag Game Changer)", () => {
    const r = computeBracket([card("Ancient Tomb")]);
    expect(r.bracket).toBe(4);
    expect(r.gcCount).toBe(1);
    expect(r.fastManaCount).toBe(1);
    expect(r.fastMana).toEqual([{ name: "Ancient Tomb", qty: 1 }]);
    expect(r.reasons[0]).toContain("fast mana");
  });

  it("Bracket 4: max 3 fast mana; 4 fast mana → Bracket 5", () => {
    const ok = computeBracket([
      card("Ancient Tomb", { gameChanger: true }),
      card("Chrome Mox", { gameChanger: true }),
      card("Mox Diamond", { gameChanger: true }),
      card("A", { gameChanger: true }),
      card("B", { gameChanger: true }),
      card("C", { gameChanger: true }),
    ]);
    expect(ok.bracket).toBe(4);
    expect(ok.gcCount).toBe(6);
    expect(ok.fastManaCount).toBe(3);

    const over = computeBracket([
      card("Ancient Tomb", { gameChanger: true }),
      card("Chrome Mox", { gameChanger: true }),
      card("Mox Diamond", { gameChanger: true }),
      card("Mana Vault", { gameChanger: true }),
    ]);
    expect(over.bracket).toBe(5);
    expect(over.fastManaCount).toBe(4);
    expect(over.reasons[0]).toContain("massimo 3");
  });

  it("mass land denial → Bracket 5 (vietato fino al Bracket 4)", () => {
    const r = computeBracket([card("Armageddon", { massLandDenial: true })]);
    expect(r.bracket).toBe(5);
    expect(r.reasons[0]).toContain("Armageddon");
  });

  it("turni extra: 1 ammesso (resta B2/B3), 2+ → Bracket 4", () => {
    const one = computeBracket([card("Time Warp", { extraTurn: true })]);
    expect(one.bracket).toBe(2);
    expect(one.extraTurns).toEqual([{ name: "Time Warp", qty: 1 }]);
    expect(one.reasons.some((x) => x.includes("Turni extra"))).toBe(true);

    const oneWithGc = computeBracket([
      card("Rhystic Study", { gameChanger: true }),
      card("Time Warp", { extraTurn: true }),
    ]);
    expect(oneWithGc.bracket).toBe(3);

    const two = computeBracket([
      card("Time Warp", { extraTurn: true }),
      card("Walk the Aeons", { extraTurn: true }),
    ]);
    expect(two.bracket).toBe(4);
    expect(two.reasons.some((x) => x.includes("Turni extra"))).toBe(true);
  });

  it("Game Changer contati per carta, non per copia (singleton)", () => {
    const r = computeBracket([
      card("A", { gameChanger: true, qty: 2 }),
      card("B", { gameChanger: true, qty: 2 }),
    ]);
    expect(r.gcCount).toBe(2);
    expect(r.bracket).toBe(3);
  });

  it("etichette aggiornate e note su B1/B5/combo", () => {
    const r = computeBracket([]);
    expect(r.notes.join(" ")).toContain("Bracket 1");
    expect(r.notes.join(" ")).toContain("combo");
    expect(BRACKET_LABEL).toEqual({
      1: "Exhibition",
      2: "Battlecruiser",
      3: "Clash",
      4: "High-Power",
      5: "Unlimited",
    });
  });
});
