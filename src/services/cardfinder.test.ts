import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  buildSearchQuery,
  fuzzyNameOk,
  landsLast,
  metaFromCard,
  resolveCardMeta,
  resolveMetaBulk,
  resolveTypeLine,
  searchCardsAdvanced,
  withPlayableRules,
  EMPTY_FILTERS,
  type SearchFilters,
  type SearchHit,
} from "@/services/cardfinder";

describe("buildSearchQuery", () => {
  it("default = tutte le carte (nessun f:commander)", () => {
    expect(buildSearchQuery(EMPTY_FILTERS)).toBe("");
    expect(buildSearchQuery({ ...EMPTY_FILTERS, commanderLegal: true })).toBe("f:commander");
  });
  it("tipo + colori tutti + cmc + rarità", () => {
    const q = buildSearchQuery({
      ...EMPTY_FILTERS,
      type: "Creature",
      colors: ["G", "R"],
      colorMode: "all",
      mvOp: "<=",
      mv: 3,
      rarity: "rare",
    });
    expect(q).toBe("t:creature c:g c:r mv<=3 r:rare");
  });
  it("colori any = OR, identità = dentro i colori scelti (subset)", () => {
    const q = buildSearchQuery({
      ...EMPTY_FILTERS,
      colors: ["W", "U"],
      colorMode: "any",
      identity: ["R", "G"],
      identityMode: "all",
    });
    expect(q).toBe("(c:w OR c:u) id<=rg");
    expect(
      buildSearchQuery({ ...EMPTY_FILTERS, identity: ["W", "U"], identityMode: "any" }),
    ).toBe("(id<=w OR id<=u)");
  });
  it("modalità colore: solo selezionati e conteggi (bicolore/tricolore)", () => {
    expect(
      buildSearchQuery({ ...EMPTY_FILTERS, colors: ["W", "U"], colorMode: "exact" }),
    ).toBe("c=wu");
    expect(buildSearchQuery({ ...EMPTY_FILTERS, colorMode: "one" })).toBe("c=1");
    expect(buildSearchQuery({ ...EMPTY_FILTERS, colors: ["W"], colorMode: "two" })).toBe("c=2");
    expect(buildSearchQuery({ ...EMPTY_FILTERS, colorMode: "three" })).toBe("c=3");
    expect(buildSearchQuery({ ...EMPTY_FILTERS, colorMode: "multi" })).toBe("c>=2");
    expect(buildSearchQuery({ ...EMPTY_FILTERS, colors: ["C"], colorMode: "exact" })).toBe("c=0");
    // "Una qualsiasi" con incolore include anche le carte incolori
    expect(
      buildSearchQuery({ ...EMPTY_FILTERS, colors: ["W", "C"], colorMode: "any" }),
    ).toBe("(c:w OR c:colorless)");
    // esempio: artefatti bicolore nell'identità del comandante
    expect(
      buildSearchQuery({
        ...EMPTY_FILTERS,
        type: "Artifact",
        colors: [],
        colorMode: "two",
        identity: ["W", "U", "R", "G"],
        identityMode: "all",
      }),
    ).toBe("t:artifact c=2 id<=wurg");
  });
  it("incolori, set, costo mana, stats, oracolo", () => {
    expect(buildSearchQuery({ ...EMPTY_FILTERS, colors: ["C"], identity: ["C"] })).toBe(
      "c:colorless id=colorless",
    );
    expect(
      buildSearchQuery({
        ...EMPTY_FILTERS,
        set: "40K",
        manaCost: "{2}{G}{G}",
        powOp: ">=",
        pow: 4,
        touOp: "<=",
        tou: 2,
        loyOp: "=",
        loy: 3,
        oracle: "draw a card",
      }),
    ).toBe("e:40k mana:{2}{G}{G} pow>=4 tou<=2 loy=3 o:\"draw a card\"");
  });
  it("gestisce valori con spazi/apostrofi e input potenzialmente invalidi", () => {
    // tipo dal catalogo con spazio (es. Time Lord) → tra virgolette
    expect(buildSearchQuery({ ...EMPTY_FILTERS, type: "Time Lord" })).toBe('t:"time lord"');
    // typeText: trattino-en dash ignorato, apostrofo quotato, trattino interno ok
    expect(
      buildSearchQuery({ ...EMPTY_FILTERS, typeText: "Creature - Assembly-Worker C'tan" }),
    ).toBe('t:creature t:assembly-worker t:"c\'tan"');
    // parentesi non chiuse nel testo libero → bilanciate (niente 400 Scryfall)
    expect(buildSearchQuery({ ...EMPTY_FILTERS, text: "Sol Ring (CMM" })).toBe("(Sol Ring (CMM))");
    // virgolette interne nell'oracolo rimosse
    expect(buildSearchQuery({ ...EMPTY_FILTERS, oracle: '"say "hi""' })).toBe('o:"say hi"');
    // graffe del costo di mana riequilibrate; termini vuoti scartati
    expect(buildSearchQuery({ ...EMPTY_FILTERS, manaCost: "{2" })).toBe("mana:{2}");
    expect(buildSearchQuery({ ...EMPTY_FILTERS, manaCost: "{" })).toBe("");
    expect(buildSearchQuery({ ...EMPTY_FILTERS, text: "()" })).toBe("");
  });
  it("testo libero in coda, leggendari per comandanti", () => {
    expect(buildSearchQuery({ ...EMPTY_FILTERS, text: "dragon", legendaryOnly: true })).toBe(
      "t:legendary (dragon)",
    );
    expect(
      buildSearchQuery({ ...EMPTY_FILTERS, text: "dragon", legendaryOnly: true, commanderLegal: true }),
    ).toBe("f:commander t:legendary (dragon)");
  });
  it("Karakas: terra leggendaria di identità W (incolore come carta), bannata in Commander", () => {
    // Senza f:commander (default): Karakas compare.
    expect(
      buildSearchQuery({
        ...EMPTY_FILTERS,
        text: "Karakas",
        type: "land",
        legendaryOnly: true,
        identity: ["W"],
      }),
    ).toBe("t:legendary t:land id<=w (Karakas)");
    // Con "Solo legali Commander" viene esclusa.
    expect(
      buildSearchQuery({
        ...EMPTY_FILTERS,
        commanderLegal: true,
        text: "Karakas",
        type: "land",
        legendaryOnly: true,
        identity: ["W"],
      }),
    ).toBe("f:commander t:legendary t:land id<=w (Karakas)");
  });
});

describe("withPlayableRules", () => {
  it("Commander: legalità + identità del comandante (Aragorn WURG)", () => {
    expect(
      withPlayableRules("t:artifact c=2", {
        format: "commander",
        commanderIdentity: ["W", "U", "R", "G"],
      }),
    ).toBe("t:artifact c=2 f:commander id<=wurg");
    expect(
      withPlayableRules("(dragon)", { format: "commander", commanderIdentity: [] }),
    ).toBe("(dragon) f:commander id=colorless");
  });
  it("altri formati: solo legalità; Liste/Altro nessun vincolo", () => {
    expect(withPlayableRules("t:creature", { format: "standard" })).toBe("t:creature f:standard");
    expect(withPlayableRules("t:creature", { format: "modern" })).toBe("t:creature f:modern");
    expect(withPlayableRules("t:creature", { format: "other" })).toBe("t:creature");
    expect(withPlayableRules("  ", { format: "commander" })).toBe("f:commander");
  });
  it("protegge le OR del testo libero con parentesi", () => {
    expect(
      withPlayableRules("t:fish OR t:bird", { format: "commander", commanderIdentity: ["U"] }),
    ).toBe("(t:fish OR t:bird) f:commander id<=u");
  });
});

describe("landsLast", () => {
  const hit = (name: string, typeLine: string): SearchHit => ({
    id: name,
    name,
    setCode: "",
    setName: "",
    collectorNumber: "",
    typeLine,
    colorIdentity: [],
    hasBack: false,
  });
  it("terre in fondo, resto stabile", () => {
    const out = landsLast([
      hit("Forest", "Basic Land — Forest"),
      hit("Bolt", "Instant"),
      hit("Tower", "Artifact Land"),
      hit("Elf", "Creature"),
    ]);
    expect(out.map((h) => h.name)).toEqual(["Bolt", "Elf", "Forest", "Tower"]);
  });
});

describe("searchCardsAdvanced order/dir", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ status: 200, ok: true, json: async () => ({ data: [], total_cards: 0 }) })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("passa order e dir a Scryfall", async () => {
    const ctrl = new AbortController();
    await searchCardsAdvanced("f:commander", { order: "cmc", dir: "asc" }, ctrl.signal);
    const url = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls[0]?.[0] ?? "";
    expect(url).toContain("order=cmc");
    expect(url).toContain("dir=asc");
  });

  it("400: riporta il dettaglio Scryfall invece di un generico errore", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        status: 400,
        ok: false,
        json: async () => ({ details: "Your search contains unclosed parentheses." }),
      })),
    );
    await expect(
      searchCardsAdvanced("(foo", { order: "edhrec", dir: "auto" }, new AbortController().signal),
    ).rejects.toThrow("Scryfall 400: Your search contains unclosed parentheses.");
  });

  it("429: messaggio chiaro sul limite richieste", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        status: 429,
        ok: false,
        json: async () => ({ details: "You are being rate-limited." }),
      })),
    );
    await expect(
      searchCardsAdvanced("dragon", { order: "edhrec", dir: "auto" }, new AbortController().signal),
    ).rejects.toThrow(/limitando le richieste/);
  });
});

describe("resolveTypeLine", () => {
  const UUID = "12345678-1234-1234-1234-1234567890ab";
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith(`/cards/${UUID}`)) {
          return { ok: true, status: 200, json: async () => ({ type_line: "Sorcery" }) };
        }
        if (url.includes("named?exact=Necron%20Warrior&set=t40k")) {
          return { ok: true, status: 200, json: async () => ({ type_line: "Token Creature — Necron Warrior" }) };
        }
        if (url.includes("named?exact=Lightning%20Bolt")) {
          return { ok: true, status: 200, json: async () => ({ type_line: "Instant" }) };
        }
        if (url.includes("named?exact=Insect")) {
          return { ok: false, status: 404, json: async () => ({}) };
        }
        if (url.includes("named?fuzzy=Insect")) {
          return { ok: true, status: 200, json: async () => ({ type_line: "Token Creature — Insect" }) };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("UUID Scryfall: una sola chiamata diretta", async () => {
    const ctrl = new AbortController();
    const t = await resolveTypeLine({ name: "Qualsiasi", provider: "scryfall", providerId: UUID }, ctrl.signal);
    expect(t).toBe("Sorcery");
    expect((fetch as unknown as { mock: { calls: string[][] } }).mock.calls).toHaveLength(1);
  });

  it("nome+set disambigua i token", async () => {
    const ctrl = new AbortController();
    const t = await resolveTypeLine({ name: "Necron Warrior", setCode: "T40K" }, ctrl.signal);
    expect(t).toBe("Token Creature — Necron Warrior");
  });

  it("esatto, poi fuzzy come rete di sicurezza", async () => {
    const ctrl = new AbortController();
    expect(await resolveTypeLine({ name: "Lightning Bolt" }, ctrl.signal)).toBe("Instant");
    // Insect ambiguo: exact 404 → fuzzy risolve
    expect(await resolveTypeLine({ name: "Insect" }, ctrl.signal)).toBe("Token Creature — Insect");
    // tutto fallisce → null
    expect(await resolveTypeLine({ name: "Xyzzy Mai Esistita" }, ctrl.signal)).toBeNull();
  });

  it("fuzzy con nome diverso scartato (meglio unknown che sezione errata)", async () => {
    const ctrl = new AbortController();
    const r = await resolveCardMeta({ name: "Dark Ritual" }, ctrl.signal);
    expect(r).toBeNull();
  });
});

describe("fuzzyNameOk", () => {
  it("contenimento normalizzato", () => {
    expect(fuzzyNameOk("Insect", "Giant Insect")).toBe(true);
    expect(fuzzyNameOk("Palantir", "Palantír of Orthanc")).toBe(true);
    expect(fuzzyNameOk("Fire // Ice", "Fire // Ice")).toBe(true);
    expect(fuzzyNameOk("Sol Ring", "Mana Crypt")).toBe(false);
    expect(fuzzyNameOk("", "Bolt")).toBe(false);
  });
});

describe("metaFromCard", () => {
  it("estrae tipo/costo/cmc/prezzo, facce DFC come fallback", () => {
    expect(
      metaFromCard({ type_line: "Artifact", mana_cost: "{2}", cmc: 2, prices: { usd: "1.5" } }),
    ).toMatchObject({ typeLine: "Artifact", cmc: 2, priceUsd: "1.5" });
    // dati per EDHPowerLevel e bracket: rank EDHREC + Reserved List
    expect(
      metaFromCard({ type_line: "Instant", edhrec_rank: 41, reserved: false }),
    ).toMatchObject({ edhrecRank: 41, reserved: undefined });
    expect(
      metaFromCard({ type_line: "Artifact", edhrec_rank: null, reserved: true }),
    ).toMatchObject({ edhrecRank: undefined, reserved: true });
    expect(
      metaFromCard({ card_faces: [{ type_line: "Instant", mana_cost: "{U}" }] }),
    ).toMatchObject({ typeLine: "Instant", manaCost: "{U}" });
    expect(metaFromCard({})).toBeNull();
    expect(metaFromCard(null)).toBeNull();
  });

  it("porta il layout (segnale esatto dei token)", () => {
    expect(metaFromCard({ type_line: "Token Creature — Orc Army", layout: "token" })).toMatchObject({
      typeLine: "Token Creature — Orc Army",
      layout: "token",
    });
    expect(metaFromCard({ type_line: "Legendary Artifact", layout: "normal" })?.layout).toBe("normal");
  });

  it("porta il tipo set (set di soli token: «Poison Counter»)", () => {
    expect(metaFromCard({ type_line: "Card", layout: "normal", set_type: "token" })?.setType).toBe("token");
    expect(metaFromCard({ type_line: "Instant", set_type: "expansion" })?.setType).toBe("expansion");
  });

  it("porta i segnali Commander Brackets da Scryfall", () => {
    expect(
      metaFromCard({
        name: "Rhystic Study",
        type_line: "Enchantment",
        game_changer: true,
        oracle_text: "Whenever an opponent casts a spell, ...",
      })?.gameChanger,
    ).toBe(true);
    expect(metaFromCard({ name: "Sol Ring", type_line: "Artifact", game_changer: false })?.gameChanger).toBeUndefined();

    expect(
      metaFromCard({ name: "Time Warp", type_line: "Sorcery", oracle_text: "Take an extra turn after this one." })
        ?.extraTurn,
    ).toBe(true);
    expect(
      metaFromCard({ name: "Armageddon", type_line: "Sorcery", oracle_text: "Destroy all lands." })?.massLandDenial,
    ).toBe(true);
    expect(
      metaFromCard({ name: "Rampant Growth", type_line: "Sorcery", oracle_text: "Search your library for a basic land card." })
        ?.massLandDenial,
    ).toBeUndefined();
  });

  it("segnali anche dalle facce DFC (oracle text di entrambe)", () => {
    expect(
      metaFromCard({
        name: "Boom // Bust",
        card_faces: [
          { type_line: "Sorcery", oracle_text: "Destroy target land." },
          { type_line: "Sorcery", oracle_text: "Destroy all lands." },
        ],
      })?.massLandDenial,
    ).toBe(true);
  });
});

describe("resolveMetaBulk", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes("/cards/collection")) {
          const body = JSON.parse(String((init as { body?: string })?.body ?? "{}")) as {
            identifiers?: { name?: string; set?: string }[];
          };
          const data = (body.identifiers ?? [])
            .filter((i) => i.name?.toLowerCase() !== "sconosciuta")
            .map((i) => ({
              id: `uuid-${i.name}`,
              name: i.name,
              set: i.set ?? "lea",
              type_line: i.name === "Swamp" ? "Basic Land — Swamp" : "Instant",
              cmc: 1,
            }));
          return {
            ok: true,
            status: 200,
            json: async () => ({
              data,
              not_found: [{ name: "Sconosciuta" }],
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("match esatti in una botta, miss separati", async () => {
    const ctrl = new AbortController();
    const refs = [
      { name: "Lightning Bolt", setCode: "LEA" },
      { name: "Swamp" },
      { name: "Sconosciuta" },
      { name: "  " },
    ];
    const { found, missing } = await resolveMetaBulk(refs, ctrl.signal);
    expect(found).toHaveLength(2);
    expect(found.find((f) => f.ref.name === "Swamp")?.meta.typeLine).toBe("Basic Land — Swamp");
    expect(missing.map((r) => r.name.trim()).sort()).toEqual(["", "Sconosciuta"]);
    // una sola chiamata POST per 4 ref
    const calls = (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.[0])).toContain("/cards/collection");
  });

  it("abort → tutti missing, mai throw", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const { found, missing } = await resolveMetaBulk([{ name: "Bolt" }], ctrl.signal);
    expect(found).toHaveLength(0);
    expect(missing).toHaveLength(1);
  });
});

export type { SearchFilters };
