import { describe, expect, it } from "vitest";
import { formatOf, profileOfManifest, sortOfManifest } from "@/lib/deckformats";

describe("deckformats", () => {
  it("progetti storici senza campi = Commander", () => {
    const p = profileOfManifest(undefined);
    expect(p.kind).toBe("deck");
    expect(p.format).toBe("commander");
    expect(p.commanderEnabled).toBe(true);
    expect(p.sortDefault).toBe("order");
    expect(sortOfManifest(undefined)).toBe("order");
  });

  it("mazzo non Commander: niente comandante, ordinamento default inserimento", () => {
    const p = profileOfManifest({ kind: "deck", format: "standard" });
    expect(p.label).toBe("Standard");
    expect(p.commanderEnabled).toBe(false);
    expect(formatOf({ kind: "deck", format: "modern" })).toBe("modern");
    expect(sortOfManifest({ kind: "deck", format: "standard" })).toBe("order");
  });

  it("tipo Lista: lista autonoma, default Colore + mana value", () => {
    const p = profileOfManifest({ kind: "upgrade", format: "commander" });
    expect(p.kind).toBe("upgrade");
    expect(p.label).toBe("Lista");
    expect(p.commanderEnabled).toBe(false);
    expect(p.sortDefault).toBe("colorCmc");
    expect(sortOfManifest({ kind: "upgrade" })).toBe("colorCmc");
  });

  it("l'ordinamento salvato vince sul default", () => {
    expect(sortOfManifest({ kind: "upgrade", sortBy: "order" })).toBe("order");
    expect(sortOfManifest({ kind: "deck", format: "modern", sortBy: "colorCmc" })).toBe("colorCmc");
  });

  it("formato sconosciuto → Commander", () => {
    expect(formatOf({ kind: "deck", format: "boh" as never })).toBe("commander");
  });
});
